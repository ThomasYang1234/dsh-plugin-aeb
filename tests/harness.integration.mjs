// Offline integration with the real DSH agent loop. Only the model and shell are fixtures.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import test from 'node:test'
import { fileURLToPath, pathToFileURL } from 'node:url'
import * as plugin from '../src/index.js'
import { DIGEST_SYSTEM_MARKER } from '../src/digest.js'
import { MemoryService } from '../src/memory.js'
import { bankIdFor, studioPaths } from '../src/store.js'

const require = createRequire(resolve(process.env.DSH_TEST_ROOT || process.cwd(), 'package.json'))
const load = name => import(pathToFileURL(require.resolve('@deepseek-ai/' + name)).href)
const { Context } = await load('cordis')
const { LlmAdapter, createUserMessage } = await load('dsh-llm')
const python = process.env.AEB_PYTHON || (process.platform === 'win32' ? 'python' : 'python3')
const server = fileURLToPath(new URL('../bridge/server.py', import.meta.url))
const command = 'pytest -q'
const conclusion = 'Check the test environment before retrying.'

class ScriptedAdapter extends LlmAdapter {
  requests = []
  digestRequests = []

  constructor(shell, digestReply = null, shortTurn = false) {
    super()
    this.shell = shell
    this.digestReply = digestReply
    this.shortTurn = shortTurn
  }

  startTurn(turn) {
    this.turn = turn
    this.requests = []
  }

  async *stream(request) {
    if (typeof request.system === 'string' && request.system.includes(DIGEST_SYSTEM_MARKER)) {
      this.digestRequests.push(request)
      assert.equal(typeof this.digestReply, 'string', 'Unexpected automatic digest request')
      yield { type: 'block-start', index: 0, blockType: 'text' }
      yield { type: 'text-delta', index: 0, text: this.digestReply }
      yield { type: 'block-end', index: 0, block: { type: 'text', text: this.digestReply } }
      yield { type: 'usage', usage: { inputTokens: 354, outputTokens: 92 } }
      yield { type: 'finish', reason: { kind: 'stop' } }
      return
    }
    const step = this.requests.push(request)
    assert.ok(step <= 4, 'Unexpected model request after the final reply')
    if (step <= 3 && !this.shortTurn) {
      const id = this.turn + '-retry-' + step
      const name = this.shell
      const args = JSON.stringify({ command, description: 'Run the project test suite' })
      yield { type: 'block-start', index: 0, blockType: 'tool-call' }
      yield { type: 'tool-call-delta', index: 0, id, name, argumentsDelta: args }
      yield { type: 'block-end', index: 0, block: { type: 'tool-call', id, name, arguments: args } }
      yield { type: 'finish', reason: { kind: 'tool-calls' } }
    } else {
      yield { type: 'block-start', index: 0, blockType: 'text' }
      yield { type: 'text-delta', index: 0, text: conclusion }
      yield { type: 'block-end', index: 0, block: { type: 'text', text: conclusion } }
      yield { type: 'finish', reason: { kind: 'stop' } }
    }
  }
}

async function runScenario(options = {}) {
  const scratch = await mkdtemp(join(tmpdir(), 'aeb-dsh-'))
  const memory = join(scratch, 'memory')
  try {
    const result = await runTurns(scratch, memory, options)
    const store = JSON.parse(await readFile(join(memory, 'store_metadata.json'), 'utf8'))
    let memoryState = null
    let digestBudget = null
    if (options.autoSummarize) {
      memoryState = JSON.parse(await readFile(join(scratch, 'aeb-home', 'aeb-memory', 'memory.json'), 'utf8'))
      digestBudget = JSON.parse(await readFile(join(scratch, 'aeb-home', 'aeb-memory', 'digest.json'), 'utf8'))
    }
    return { ...result, snapshot: store.current_snapshot_id, memoryState, digestBudget }
  } finally {
    await rm(scratch, { recursive: true, force: true, maxRetries: 3 })
  }
}

async function runTurns(scratch, memory, {
  turns = 1, learning = 'off', shell = 'bash', progressSignal = false, withMemory = false,
  pauseLearning = false, autoSummarize = false, digestReply = null, shortTurn = false,
}) {
  const ctx = new Context()
  let handle
  const previousHome = process.env.DSH_HOME
  // Studio's timeline and workspace index are local state: isolate them too.
  process.env.DSH_HOME = join(scratch, 'aeb-home')
  try {
    if (pauseLearning || autoSummarize) {
      const controlsFile = studioPaths().controls
      await mkdir(dirname(controlsFile), { recursive: true })
      await writeFile(controlsFile, JSON.stringify({
        version: 1,
        learningPaused: pauseLearning ? { [bankIdFor(memory)]: true } : {},
        autoSummarize: autoSummarize ? { [bankIdFor(memory)]: true } : {},
      }), 'utf8')
    }
    if (learning === 'off') {
      execFileSync(python, ['-IB', server, 'demo-store', memory], { timeout: 20_000, windowsHide: true })
    }
    for (const service of [
      'llm', 'session-store', 'session-data-persisted', 'session-projection',
      'system-prompt', 'tools', 'tool-registry-native', 'agent', 'agent-loop', 'fs-local', 'working-directory',
    ]) {
      const mod = await load('dsh-' + service)
      await ctx.plugin(mod.default ?? mod)
    }
    const adapter = new ScriptedAdapter(shell, digestReply, shortTurn)
    ctx.llm.registerAdapter(['offline'], adapter)
    const dispatched = []
    ctx.tools.register({
      name: shell,
      description: 'Simulate a foreground shell command in memory.',
      parameters: {
        type: 'object', required: ['command', 'description'],
        properties: { command: { type: 'string' }, description: { type: 'string' } },
      },
      output: {
        schema: { type: 'object', additionalProperties: true },
        render: (_, value) => [{ type: 'text', text: value.stdout.text + '\n[exit code: ' + value.exitCode + ']' }],
        // The trusted tool reports no progress only on the second failure.
        presentationMeta: (_, value) => progressSignal && dispatched.length === 2
          ? { cwd: value.cwd, aeb: { materialProgress: false } }
          : { cwd: value.cwd },
      },
      async execute(args, exec) {
        dispatched.push([exec.callId, args.command])
        return {
          kind: 'foreground', cwd: scratch, exitCode: 1, signal: null, timeoutMs: 10_000, timedOut: false, aborted: false,
          stdout: { text: 'not found', truncated: false }, stderr: { text: '', truncated: false },
        }
      },
    })
    if (withMemory) {
      const seeded = new MemoryService({ file: join(process.env.DSH_HOME, 'aeb-memory', 'memory.json'), workspace: scratch })
      await seeded.ready
      await seeded.noteWorkspace(scratch)
      await seeded.perform({ surface: 'ui', workspace: scratch }, { action: 'remember', text: '回答先给结论，再说明理由。', kind: 'preference', pinned: true, tags: ['style'] })
      await seeded.queue
    }
    await ctx.plugin(plugin, { memory, python, learning, trace: true })
    if (withMemory) {
      const memoryTool = ctx.tools.get('aeb_memory')
      assert.ok(memoryTool, 'AEB Memory exposes an agent-callable tool')
      const memoryExec = { agent: { session: { id: 'memory-integration', header: { cwd: scratch } } } }
      const proposed = await memoryTool.execute({
        action: 'propose', text: 'Candidate preference that must never be recalled', kind: 'preference',
      }, memoryExec)
      assert.equal(proposed.ok, true)
      assert.equal(proposed.record.status, 'candidate')
      // An agent cannot self-activate a memory without an explicit user remember request.
      const implicit = await memoryTool.execute({ action: 'remember', text: 'Implicit active attempt must only become a candidate', kind: 'preference' }, memoryExec)
      assert.equal(implicit.ok, true)
      assert.equal(implicit.requiresApproval, true)
      assert.equal(implicit.record.status, 'candidate')
      const denied = await memoryTool.execute({ action: 'approve', id: implicit.record.id }, memoryExec)
      assert.deepEqual(denied, { ok: false, error: 'MEMORY_USER_ONLY' })
    }
    handle = await ctx.agents.create({
      sessionId: 'aeb-integration',
      agentOptions: { provider: 'offline', model: 'script' },
      meta: { cwd: scratch },
    })
    const agent = handle.agent
    assert.equal(resolve(ctx.get('workingDirectory').get(agent.session)), resolve(scratch),
      'DSH 0.4 workingDirectory service is mounted and owns the session directory')
    const counts = []
    for (let turn = 1; turn <= turns; turn++) {
      // Deliberately start the next turn immediately. AEB must await the previous commit.
      adapter.startTurn(turn)
      const seq = agent.session.seq
      const before = dispatched.length
      agent.followup(createUserMessage({
        source: { kind: 'user' },
        content: [{ type: 'text', text: 'Run the test suite and investigate any failure.' }],
      }))
      await agent.whenIdle()
      const events = await agent.session.readEvents(seq)
      const records = type => events.filter(event => event.type === type).map(event => event.data)
      assert.deepEqual(records('turn/end').map(end => end.reason), [{ kind: 'completed' }])
      const replies = records('assistant/message').map(entry => entry.message.content)
      if (shortTurn) {
        assert.equal(replies.length, 1)
        assert.equal(replies[0][0].text, conclusion)
        assert.equal(dispatched.length, 0)
        continue
      }
      assert.deepEqual(replies.map(blocks => blocks.filter(b => b.type === 'tool-call').length), [1, 1, 1, 0])
      assert.equal(replies.at(-1)[0].text, conclusion)
      assert.equal(adapter.requests.length, 4)
      const veto = !pauseLearning && turn === turns
      const ids = [1, 2, 3].map(step => turn + '-retry-' + step)
      const results = records('tool/result').map(entry => entry.message)
      assert.deepEqual(results.map(m => [m.toolCallId, !!m.isError]), [
        [ids[0], false], [ids[1], false], [ids[2], veto],
      ])
      assert.deepEqual(dispatched.slice(before), ids.slice(0, veto ? 2 : 3).map(id => [id, command]))
      counts.push(dispatched.length - before)
    }
    if (!pauseLearning && !shortTurn) {
      const denial = adapter.requests[3].messages.findLast(m => m.role === 'tool')
      assert.ok(denial?.isError, 'The model must see the denied call as a failed tool result')
      assert.match(denial.content.map(b => b.text).join(' '), /AEB ENFORCE/)
    }
    if (autoSummarize) {
      const ledgerFile = studioPaths().digest
      let finished = false
      for (let attempt = 0; attempt < 500; attempt++) {
        try {
          const ledger = JSON.parse(await readFile(ledgerFile, 'utf8'))
          const last = ledger.banks[bankIdFor(memory)]?.last
          if (last?.turn === turns && last.status !== 'running') {
            finished = true
            break
          }
        } catch { /* Wait for the first atomic ledger write. */ }
        await new Promise(resolve => setTimeout(resolve, 20))
      }
      assert.equal(finished, true, 'The opt-in digest should settle before teardown')
    } else {
      assert.equal(adapter.digestRequests.length, 0, 'Auto-summary must not make a model call unless enabled for the bank')
      await assert.rejects(readFile(studioPaths().digest), { code: 'ENOENT' })
    }
    return { counts, requests: adapter.requests, digestRequests: adapter.digestRequests }
  } finally {
    // Disposal waits for the final post-turn worker, including a skipped redirect.
    await handle?.dispose()
    await ctx.fiber.dispose()
    if (previousHome === undefined) delete process.env.DSH_HOME
    else process.env.DSH_HOME = previousHome
  }
}

test('DSH delivers an AEB veto before dispatching the third identical failure', { timeout: 60_000 }, async () => {
  const { counts, snapshot } = await runScenario()
  assert.deepEqual(counts, [2])
  assert.equal(snapshot, 'M_000006')
})

test('An empty store learns from six pwsh turns and intervenes in the seventh', { timeout: 120_000 }, async () => {
  const { counts, snapshot } = await runScenario({ turns: 7, learning: 'retry', shell: 'pwsh' })
  assert.deepEqual(counts, [3, 3, 3, 3, 3, 3, 2])
  assert.equal(snapshot, 'M_000006')
})

test('Trusted no-progress metadata delivers advice on the third model request', { timeout: 60_000 }, async () => {
  const { requests } = await runScenario({ progressSignal: true })
  // DSH keeps the history, with only the latest runtime snapshot in effect.
  const advice = requests.map(request => request.messages
    .findLast(m => m.source?.kind === 'runtime-context')?.content.map(b => b.text).join('\n') ?? '')
  assert.doesNotMatch(advice[1], /\[AEB/)
  assert.match(advice[2], /\[AEB/)
  assert.match(advice[2], /<AEB_ADVICE_PACKET>/)
  assert.doesNotMatch(advice[3], /<AEB_ADVICE_PACKET>/)
})

test('AEB Memory injects active workspace memory into DSH context and excludes candidates', { timeout: 60_000 }, async () => {
  const { requests } = await runScenario({ withMemory: true })
  const runtimeText = request => request.messages.findLast(m => m.source?.kind === 'runtime-context')?.content.map(b => b.text).join('\n') ?? ''
  const first = runtimeText(requests[0])
  assert.match(first, /<AEB_MEMORY_CONTEXT>/)
  assert.match(first, /回答先给结论，再说明理由。/)
  assert.match(first, /pinned/)
  assert.doesNotMatch(first, /Candidate preference that must never be recalled/)
  assert.match(runtimeText(requests[1]), /<AEB_MEMORY_CONTEXT>/)
})

test('Paused automatic learning keeps binding active but does not advance the experience store', { timeout: 120_000 }, async () => {
  const { counts, snapshot } = await runScenario({ turns: 7, learning: 'retry', shell: 'pwsh', pauseLearning: true })
  assert.deepEqual(counts, [3, 3, 3, 3, 3, 3, 3])
  assert.equal(snapshot, 'M_000000')
})

test('Opt-in post-turn digest uses the real session model and only saves reviewable candidates', { timeout: 60_000 }, async () => {
  const digestReply = JSON.stringify({ memories: [{
    text: 'When the same test command fails twice, change the hypothesis instead of retrying it unchanged.',
    kind: 'pitfall',
    tags: ['testing', 'retry'],
    evidence: 'Two test attempts failed and a third identical attempt was vetoed as a repeated failure.',
  }] })
  const { counts, digestRequests, memoryState, digestBudget } = await runScenario({
    autoSummarize: true, digestReply,
  })
  assert.deepEqual(counts, [2])
  assert.equal(digestRequests.length, 1)
  const [request] = digestRequests
  assert.equal(request.provider, 'offline')
  assert.equal(request.model, 'script')
  assert.equal(request.maxTokens, 700)
  assert.equal(request.temperature, 0.1)
  assert.equal(request.tools, undefined)
  assert.match(request.system, new RegExp(DIGEST_SYSTEM_MARKER))
  const prompt = request.messages[0].content.filter(block => block.type === 'text').map(block => block.text).join('\n')
  assert.match(prompt, /Run the test suite and investigate any failure\./)
  assert.match(prompt, /TOOL_CALL bash/)
  assert.match(prompt, /AEB ENFORCE/)
  assert.doesNotMatch(prompt, /<AEB_ADVICE_PACKET>|<AEB_MEMORY_CONTEXT>/)

  assert.equal(memoryState.memories.length, 1)
  const [candidate] = memoryState.memories
  assert.equal(candidate.status, 'candidate')
  assert.equal(candidate.pinned, false)
  assert.equal(candidate.kind, 'pitfall')
  assert.equal(candidate.text, 'When the same test command fails twice, change the hypothesis instead of retrying it unchanged.')
  assert.match(candidate.evidence, /Two test attempts failed/)
  assert.equal(candidate.source.kind, 'agent')
  assert.equal(candidate.source.via, 'digest')
  assert.equal(candidate.source.turn, 1)
  assert.equal(candidate.source.digest.turn, 1)
  assert.equal(candidate.source.digest.provider, 'offline')
  assert.equal(candidate.source.digest.model, 'script')
  assert.match(candidate.source.digest.transcriptHash, /^[a-f0-9]{24}$/)
  assert.match(candidate.source.session, /^[a-f0-9]{8}$/)
  assert.equal(memoryState.memories.filter(memory => memory.status === 'active').length, 0)

  const ledgers = Object.values(digestBudget.banks)
  assert.equal(ledgers.length, 1)
  assert.equal(ledgers[0].calls.length, 1)
  assert.deepEqual(ledgers[0].seen, [candidate.source.session + ':1'])
  const { last } = ledgers[0]
  assert.equal(last.session, candidate.source.session)
  assert.equal(last.turn, 1)
  assert.equal(last.status, 'completed')
  assert.equal(last.saved, 1)
  assert.equal(last.proposed, 1)
  assert.equal(last.reserved, true)
  assert.deepEqual([last.provider, last.model, last.inputTokens, last.outputTokens], ['offline', 'script', 354, 92])
  assert.doesNotMatch(JSON.stringify(digestBudget), /pytest|AEB ENFORCE|Run the test suite|aeb-integration|hypothesis/)
})

test('An enabled short DSH turn records a free skip without a model request', { timeout: 60_000 }, async () => {
  const { digestRequests, memoryState, digestBudget } = await runScenario({ autoSummarize: true, shortTurn: true })
  assert.equal(digestRequests.length, 0)
  const [ledger] = Object.values(digestBudget.banks)
  assert.deepEqual(ledger.calls, [])
  assert.deepEqual(ledger.seen, [])
  assert.equal(ledger.last.status, 'skipped')
  assert.equal(ledger.last.reason, 'insufficient_evidence')
  assert.equal(ledger.last.reserved, false)
  assert.equal(memoryState.memories.length, 0)
})

test('Invalid DSH digest JSON consumes one call but leaves no memory or raw reply', { timeout: 60_000 }, async () => {
  const { digestRequests, memoryState, digestBudget } = await runScenario({
    autoSummarize: true, digestReply: 'INVALID_REPLY_DO_NOT_STORE',
  })
  assert.equal(digestRequests.length, 1)
  const [ledger] = Object.values(digestBudget.banks)
  assert.equal(ledger.calls.length, 1)
  assert.equal(ledger.last.status, 'failed')
  assert.equal(ledger.last.reason, 'invalid_response')
  assert.equal(ledger.last.saved, 0)
  assert.equal(ledger.last.reserved, true)
  assert.equal(memoryState.memories.length, 0)
  assert.doesNotMatch(JSON.stringify([memoryState, digestBudget]), /INVALID_REPLY|pytest|Run the test suite/)
})
