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

  constructor(shell) {
    super()
    this.shell = shell
  }

  startTurn(turn) {
    this.turn = turn
    this.requests = []
  }

  async *stream(request) {
    const step = this.requests.push(request)
    assert.ok(step <= 4, 'Unexpected model request after the final reply')
    if (step <= 3) {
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
    return { ...result, snapshot: store.current_snapshot_id }
  } finally {
    await rm(scratch, { recursive: true, force: true, maxRetries: 3 })
  }
}

async function runTurns(scratch, memory, { turns = 1, learning = 'off', shell = 'bash', progressSignal = false, withMemory = false, pauseLearning = false }) {
  const ctx = new Context()
  let handle
  const previousHome = process.env.DSH_HOME
  // Studio's timeline and workspace index are local state: isolate them too.
  process.env.DSH_HOME = join(scratch, 'aeb-home')
  try {
    if (pauseLearning) {
      const controlsFile = studioPaths().controls
      await mkdir(dirname(controlsFile), { recursive: true })
      await writeFile(controlsFile, JSON.stringify({ version: 1, learningPaused: { [bankIdFor(memory)]: true } }), 'utf8')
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
    const adapter = new ScriptedAdapter(shell)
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
    if (!pauseLearning) {
      const denial = adapter.requests[3].messages.findLast(m => m.role === 'tool')
      assert.ok(denial?.isError, 'The model must see the denied call as a failed tool result')
      assert.match(denial.content.map(b => b.text).join(' '), /AEB ENFORCE/)
    }
    return { counts, requests: adapter.requests }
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
