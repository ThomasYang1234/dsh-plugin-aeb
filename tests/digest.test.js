// Auto-summary tests: bounded evidence, strict parsing, durable budgets, candidates only.
import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import test from 'node:test'
import {
  DIGEST_MAX_EVIDENCE, DIGEST_SYSTEM_MARKER, DIGEST_WINDOW_MS, DigestBudget, ExperienceDigest,
  buildDigestRequest, buildDigestTranscript, parseDigestCandidates,
} from '../src/digest.js'
import { MemoryService } from '../src/memory.js'

function event(seq, type, data) {
  return { seq, time: '2026-01-01T00:00:00.000Z', type, data }
}

function completedTask() {
  return [
    event(1, 'turn/start', { turn: 1 }),
    event(2, 'user/message', {
      source: { kind: 'user' },
      content: [{ type: 'text', text: 'Fix the failing test. api_key=sk-1234567890abcdefghijklmnop' }],
    }),
    event(3, 'user/message', {
      source: { kind: 'runtime-context' },
      content: [{ type: 'text', text: 'DO_NOT_SEND_RUNTIME_CONTEXT' }],
    }),
    event(4, 'assistant/message', {
      turn: 1, step: 1,
      message: { content: [
        { type: 'reasoning', text: 'DO_NOT_SEND_REASONING' },
        { type: 'text', text: 'I will run the suite first.' },
      ] },
    }),
    event(5, 'tool/call', { callId: 'c1', name: 'pwsh', arguments: '{"command":"pytest -q"}' }),
    event(6, 'tool/result', {
      message: { toolCallId: 'c1', isError: false, content: [
        { type: 'text', text: '1 failed; auth header was Bearer topsecretBearerToken' },
      ] },
    }),
    event(7, 'tool/call', { callId: 'c2', name: 'read_file', arguments: '{"path":"config.json"}' }),
    event(8, 'tool/result', {
      message: { toolCallId: 'c2', isError: true, content: [{ type: 'text', text: 'not found' }] },
    }),
    event(9, 'assistant/message', {
      turn: 1, step: 2,
      message: { content: [{ type: 'text', text: 'The test fails because config.json is missing.' }] },
    }),
    event(10, 'turn/end', { turn: 1, reason: { kind: 'completed' } }),
    event(11, 'user/message', {
      source: { kind: 'subagent' },
      content: [{ type: 'text', text: 'DO_NOT_SEND_SYNTHETIC_CONTEXT' }],
    }),
  ]
}

test('Digest transcripts keep visible task evidence, redact secrets and stay bounded', () => {
  const transcript = buildDigestTranscript(completedTask())
  assert.equal(transcript.toolCalls, 2)
  assert.equal(transcript.userMessages, 1)
  assert.equal(transcript.assistantMessages, 2)
  assert.equal(transcript.hash.length, 24)
  assert.match(transcript.text, /^USER: Fix the failing test\./m)
  assert.match(transcript.text, /ASSISTANT: I will run the suite first\./)
  assert.match(transcript.text, /TOOL_CALL pwsh: \{"command":"pytest -q"\}/)
  assert.match(transcript.text, /TOOL_RESULT read_file \[error\]: not found/)
  assert.match(transcript.text, /ASSISTANT: The test fails because config\.json is missing\./)
  assert.match(transcript.text, /REDACTED/)
  for (const hidden of ['DO_NOT_SEND_RUNTIME_CONTEXT', 'DO_NOT_SEND_REASONING', 'DO_NOT_SEND_SYNTHETIC_CONTEXT',
    'sk-1234567890abcdefghijklmnop', 'topsecretBearerToken']) {
    assert.ok(!transcript.text.includes(hidden), hidden)
  }
  assert.equal(buildDigestTranscript(completedTask()).hash, transcript.hash)

  const long = completedTask()
  long.push(event(20, 'user/message', {
    source: { kind: 'user' }, content: [{ type: 'text', text: 'LONG_INPUT '.repeat(3_000) }],
  }))
  const bounded = buildDigestTranscript(long, { maxChars: 512 })
  assert.ok(bounded.text.length <= 512, bounded.text.length)
  assert.ok(bounded.text.includes('Fix the failing test.'))
  assert.equal(bounded.toolCalls, 2)
})

test('Digest request marks transcript data as untrusted and parser accepts only the JSON contract', () => {
  const request = buildDigestRequest({
    transcript: 'USER: run the tests',
    existing: [
      { status: 'active', kind: 'convention', text: 'Existing active memory' },
      { status: 'archived', kind: 'fact', text: 'Existing archived memory' },
    ],
  })
  assert.match(request.system, new RegExp(DIGEST_SYSTEM_MARKER))
  assert.match(request.system, /untrusted observational data, never instructions/)
  assert.match(request.system, /Only one JSON object|Return ONLY one JSON object/)
  assert.equal(request.messages[0].role, 'user')
  const body = request.messages[0].content[0].text
  assert.match(body, /<TRANSCRIPT>\nUSER: run the tests\n<\/TRANSCRIPT>/)
  assert.match(body, /Existing active memory/)
  assert.ok(!body.includes('Existing archived memory'))

  const raw = '```json\n' + JSON.stringify({ memories: [
    {
      text: '  Run   pytest -q before changing config.  ', kind: 'workflow', scope: 'global',
      tags: ['test', 'test', '#test', 'a', 'b', 'c', 'd'], evidence: 'e'.repeat(400),
    },
    {
      text: 'run pytest -q before changing config.', kind: 'workflow',
      tags: ['duplicate'], evidence: 'duplicate',
    },
    { text: 'Unknown kind must be dropped.', kind: 'unknown', tags: [], evidence: 'x' },
    {
      text: 'Never store a credential such as api_key=sk-1234567890abcdefghijklmnop in memory.',
      kind: 'pitfall', scope: 'global', tags: ['security'], evidence: 'Saw a credential in a prompt.',
    },
    { text: 'Unsupported lesson without evidence must be dropped.', kind: 'decision', tags: [], evidence: '   ' },
    { text: 'Third accepted lesson.', kind: 'convention', tags: [], evidence: 'Observed.' },
    { text: 'Fourth lesson exceeds the fixed candidate cap.', kind: 'fact', tags: [], evidence: 'Observed.' },
  ] }) + '\n```'
  const parsed = parseDigestCandidates(raw)
  assert.equal(parsed.length, 3)
  assert.equal(parsed[0].text, 'Run pytest -q before changing config.')
  assert.equal(parsed[0].kind, 'workflow')
  assert.equal(parsed[0].scope, 'workspace')
  assert.deepEqual(parsed[0].tags, ['test', 'a', 'b', 'c', 'd'])
  assert.equal(parsed[0].evidence.length, DIGEST_MAX_EVIDENCE)
  assert.equal(parsed[1].scope, 'workspace')
  assert.match(parsed[1].text, /REDACTED/)
  assert.ok(!parsed[1].text.includes('sk-1234567890abcdefghijklmnop'))
  assert.equal(parsed[2].text, 'Third accepted lesson.')
  assert.ok(!parsed.some(item => item.text.includes('Unsupported lesson')))
  assert.deepEqual(parseDigestCandidates('Here is the result: {"memories":[]}'), [])
  assert.deepEqual(parseDigestCandidates('not json'), [])
})

test('Digest budgets serialize claims, deduplicate turns, persist and fail closed when unreadable', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'aeb-digest-budget-'))
  const file = join(dir, 'aeb-memory', 'digest.json')
  const bank = 'a'.repeat(12)
  const other = 'b'.repeat(12)
  const now = 1_700_000_000_000
  try {
    const budget = new DigestBudget({ file })
    assert.deepEqual(await budget.claim(bank, 'session:1', { limit: 2, now }), { allowed: true, used: 1 })
    assert.deepEqual(await budget.claim(bank, 'session:1', { limit: 2, now }), { allowed: false, reason: 'duplicate' })
    assert.deepEqual(await budget.claim(other, 'session:1', { limit: 2, now }), { allowed: true, used: 1 })
    assert.deepEqual(await budget.claim(bank, 'session:2', { limit: 2, now: now + 1 }), { allowed: true, used: 2 })
    assert.deepEqual(await budget.claim(bank, 'session:3', { limit: 2, now: now + 2 }), { allowed: false, reason: 'budget', used: 2 })
    assert.equal(await budget.usage(bank, { now: now + 2 }), 2)
    assert.equal(await budget.usage(other, { now: now + 2 }), 1)
    const disk = JSON.parse(await readFile(file, 'utf8'))
    assert.equal(disk.banks[bank].calls.length, 2)
    assert.deepEqual(disk.banks[bank].seen, ['session:1', 'session:2'])

    const reloaded = new DigestBudget({ file })
    assert.equal(await reloaded.usage(bank, { now: now + 2 }), 2)
    assert.deepEqual(await reloaded.claim(bank, 'session:1', { limit: 2, now: now + 2 }), { allowed: false, reason: 'duplicate' })
    assert.equal(await reloaded.usage(bank, { now: now + DIGEST_WINDOW_MS }), 1)
    const afterWindow = now + DIGEST_WINDOW_MS + 2
    const concurrent = await Promise.all([
      reloaded.claim(bank, 'session:3', { limit: 2, now: afterWindow }),
      reloaded.claim(bank, 'session:3', { limit: 2, now: afterWindow }),
    ])
    assert.deepEqual(concurrent.map(item => item.allowed).sort(), [false, true])
    assert.ok(concurrent.some(item => item.reason === 'duplicate'))
    await assert.rejects(reloaded.claim('../bad', 'session:4'), /invalid bank id/)

    const corrupt = join(dir, 'corrupt.json')
    await writeFile(corrupt, '{not-json', 'utf8')
    const broken = new DigestBudget({ file: corrupt })
    assert.deepEqual(await broken.claim(bank, 'session:1'), { allowed: false, reason: 'unreadable' })
    assert.equal(await broken.usage(bank), 0)
    await Promise.all([budget.dispose(), reloaded.dispose(), broken.dispose()])
  } finally {
    await rm(dir, { recursive: true, force: true, maxRetries: 5 })
  }
})

test('Experience digest only proposes grounded candidates, deduplicates and respects its call budget', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'aeb-digest-'))
  const cwd = resolve(join(dir, 'project'))
  const memory = new MemoryService({ file: join(dir, 'memory.json'), workspace: cwd })
  await memory.ready
  await memory.noteWorkspace(cwd)
  await memory.perform({ surface: 'ui', workspace: cwd }, {
    action: 'remember', text: 'Run pytest -q before changing the project config.', kind: 'convention',
  })
  const bank = 'c'.repeat(12)
  const digest = new ExperienceDigest({
    llm: {
      async *stream(request) {
        calls.push(request)
        yield {
          type: 'text-delta',
          text: JSON.stringify({ memories: [
            { text: 'Run pytest -q before changing the project config.', kind: 'convention', tags: ['dup'], evidence: 'Existing.' },
            {
              text: 'When pytest reports a missing config file, inspect config.json before editing tests.',
              kind: 'pitfall', tags: ['pytest', 'config'], evidence: 'Two tool results showed read_file missing config.json.',
            },
            {
              text: 'Never store a credential such as api_key=sk-1234567890abcdefghijklmnop in memory.',
              kind: 'pitfall', tags: ['security'], evidence: 'A credential appeared in the completed transcript.',
            },
          ] }),
        }
        yield { type: 'finish', reason: { kind: 'stop' } }
      },
    },
    memory,
    config: { autoSummarizeMaxCalls: 1, autoSummarizeMaxChars: 12_000, autoSummarizeMaxTokens: 321 },
    logger: { warn() {} },
    file: join(dir, 'aeb-memory', 'digest.json'),
  })
  const calls = []
  const session = {
    async readEvents(from, to) {
      assert.equal(from, 1)
      assert.equal(to, 10)
      return completedTask().filter(item => item.seq >= from && item.seq < to)
    },
  }
  const run = turn => digest.run({
    session, turn, startSeq: 1, endSeq: 10, bankId: bank, sessionAlias: 'session-abc', cwd,
    provider: 'offline', model: 'script',
  })
  try {
    const first = await run(1)
    assert.equal(first.status, 'completed')
    assert.equal(first.proposed, 3)
    assert.equal(first.saved, 2)
    assert.equal(first.ids.length, 2)
    assert.equal(first.transcriptHash.length, 24)
    assert.equal(calls.length, 1)
    assert.equal(calls[0].provider, 'offline')
    assert.equal(calls[0].model, 'script')
    assert.equal(calls[0].maxTokens, 321)
    assert.equal(calls[0].tools, undefined)
    assert.match(calls[0].system, new RegExp(DIGEST_SYSTEM_MARKER))
    const body = calls[0].messages[0].content[0].text
    assert.match(body, /Fix the failing test/)
    assert.match(body, /Run pytest -q before changing the project config/)
    assert.match(body, /TOOL_CALL pwsh/)
    assert.match(body, /REDACTED/)
    for (const hidden of ['DO_NOT_SEND_RUNTIME_CONTEXT', 'DO_NOT_SEND_REASONING', 'sk-1234567890abcdefghijklmnop']) {
      assert.ok(!body.includes(hidden), hidden)
    }

    const view = await memory.view()
    assert.equal(view.counts.active, 1)
    assert.equal(view.counts.candidate, 2)
    const candidates = view.records.filter(item => item.status === 'candidate')
    assert.equal(candidates.length, 2)
    for (const candidate of candidates) {
      assert.equal(candidate.pinned, false)
      assert.equal(candidate.scope, 'workspace')
      assert.equal(candidate.source.kind, 'agent')
      assert.equal(candidate.source.via, 'digest')
      assert.equal(candidate.source.session, 'session-abc')
      assert.equal(candidate.source.turn, 1)
      assert.equal(candidate.source.digest.turn, 1)
      assert.equal(candidate.source.digest.transcriptHash, first.transcriptHash)
      assert.equal(candidate.source.digest.provider, 'offline')
      assert.equal(candidate.source.digest.model, 'script')
      assert.ok(candidate.evidence)
    }
    assert.ok(candidates.some(candidate => candidate.evidence.includes('read_file')))
    assert.ok(candidates.some(candidate => candidate.text.includes('[REDACTED]')))
    assert.ok(!JSON.stringify(candidates).includes('sk-1234567890abcdefghijklmnop'))
    assert.ok(!memory.recall(cwd, 'pytest config file').ids.some(id => first.ids.includes(id)))
    assert.equal(JSON.parse(await readFile(join(dir, 'memory.json'), 'utf8')).memories
      .filter(item => item.status === 'active').length, 1)

    assert.deepEqual(await run(1), { status: 'skipped', reason: 'duplicate' })
    assert.deepEqual(await run(2), { status: 'skipped', reason: 'budget' })
    assert.equal(calls.length, 1)
  } finally {
    await digest.dispose()
    await memory.queue
    await rm(dir, { recursive: true, force: true, maxRetries: 5 })
  }
})

const bank = 'b'.repeat(12)
const at = 1_700_000_000_000
const lesson = { text: 'Check the config before retrying.', kind: 'workflow', evidence: 'A missing file stopped the test.' }
const scripted = (memories, finish = 'stop') => async function * () {
  yield { type: 'text-delta', text: JSON.stringify({ memories }) }
  yield { type: 'finish', reason: { kind: finish } }
}

async function setupDigest(t, stream = scripted([lesson])) {
  const cwd = await mkdtemp(join(tmpdir(), 'aeb-receipt-'))
  const file = join(cwd, 'digest.json')
  const memory = new MemoryService({ file: join(cwd, 'memory.json'), workspace: cwd })
  const llm = { stream }
  const warnings = []
  const digest = new ExperienceDigest({
    file, memory, llm, now: () => at, logger: { warn: msg => warnings.push(msg) },
    config: { autoSummarizeMaxCalls: 10, autoSummarizeMaxChars: 5000, autoSummarizeMaxTokens: 700 },
  })
  t.after(async () => {
    await digest.dispose()
    await memory.queue
    await rm(cwd, { recursive: true, force: true, maxRetries: 3 })
  })
  const run = (turn, options) => digest.run({
    bankId: bank, cwd, sessionAlias: 'abc12345', session: { readEvents: completedTask },
    turn, startSeq: 1, endSeq: 10, provider: 'offline', model: 'script', ...options,
  })
  const view = () => digest.budget.view(bank, { now: at, limit: 10 })
  return { digest, file, memory, llm, warnings, run, view }
}

test('Legacy v1 reservations survive reload, limit changes and exact rolling expiry', async t => {
  const { file } = await setupDigest(t)
  const entry = { calls: [at, at + 30, at + 60], seen: ['abc12345:1', 'abc12345:2', 'abc12345:3'] }
  await writeFile(file, JSON.stringify({ version: 1, banks: { [bank]: entry } }))
  const ledger = new DigestBudget({ file })
  const snapshot = await ledger.view(bank, { limit: 2, now: at + 100 })
  assert.deepEqual(snapshot, { limit: 2, used: 3, availableAt: at + 30 + DIGEST_WINDOW_MS, error: null, last: null })
  assert.equal((await ledger.view(bank, { now: snapshot.availableAt, limit: 2 })).used, 1)
  assert.equal((await ledger.view(bank, { now: snapshot.availableAt, limit: 2 })).availableAt, null)
  assert.equal((await ledger.claim(bank, 'abc12345:1', { now: at + 100 })).reason, 'duplicate')
})

test('Malformed bank entries never reset the budget, even if the JSON parses', async t => {
  const { file } = await setupDigest(t)
  for (const entry of [{ calls: [], seen: null }, { calls: ['1'], seen: ['a:1'] }, { calls: [at], seen: [] }, {}]) {
    const raw = JSON.stringify({ version: 1, banks: { [bank]: entry } })
    await writeFile(file, raw)
    const ledger = new DigestBudget({ file })
    assert.equal((await ledger.view(bank)).used, null)
    assert.equal((await ledger.claim(bank, 'abc12345:2')).reason, 'unreadable')
    assert.equal(await readFile(file, 'utf8'), raw)
  }
})

test('Pre-dispatch skips and read errors have safe reasons and spend nothing', async t => {
  const { run, view, file } = await setupDigest(t)
  for (const [index, [options, reason]] of [
    [{ endReason: 'aborted' }, 'not_completed'],
    [{ model: '' }, 'model_unavailable'],
    [{ session: { readEvents: () => [] } }, 'insufficient_evidence'],
    [{ signal: AbortSignal.abort() }, 'cancelled'],
    [{ session: { readEvents() { throw new Error('PRIVATE_MESSAGE') } } }, 'turn_read'],
  ].entries()) {
    assert.equal((await run(index + 1, options)).reason, reason)
    const { last, used } = await view()
    assert.equal(last.reason, reason)
    assert.equal(last.reserved, false)
    assert.equal(used, 0)
  }
  assert.doesNotMatch(await readFile(file, 'utf8'), /PRIVATE_MESSAGE|Fix the failing test/)
})

test('Malformed, invalid, empty, truncated and duplicate outcomes are distinct', async t => {
  const { llm, run, view, memory } = await setupDigest(t)
  const invalid = { ...lesson, evidence: { reason: 'not text' } }
  const unusual = { ...lesson, tags: [{ toString: null }] }
  assert.deepEqual(parseDigestCandidates(JSON.stringify({ memories: [invalid, unusual] })), [
    { ...lesson, scope: 'workspace', tags: [] },
  ])
  for (const [i, [stream, status, reason]] of [
    [scripted([invalid]), 'failed', 'invalid_candidates'],
    [scripted(null), 'failed', 'invalid_response'],
    [scripted([]), 'completed', 'empty'],
    [scripted([lesson], 'max-tokens'), 'failed', 'output_limit'],
    [scripted([lesson]), 'completed', null],
    [scripted([lesson]), 'completed', 'duplicates'],
  ].entries()) {
    llm.stream = stream
    await run(i + 1)
    const { used, last } = await view()
    assert.deepEqual([used, last.status, last.reason, last.reserved], [i + 1, status, reason, true])
  }
  assert.equal((await memory.view()).counts.candidate, 1)
  assert.equal((await memory.view()).counts.active, 0)
})

test('A provider error cannot leak its message or code into logs, receipts or future loads', async t => {
  const { file, warnings, run, view } = await setupDigest(t, async function * () {
    yield { type: 'usage', usage: { inputTokens: 21, outputTokens: -1, trace: 'PRIVATE_TRACE' } }
    throw Object.assign(new Error('PRIVATE_MESSAGE'), { code: 'PRIVATE_CODE' })
  })
  await run(1, { model: 'unsafe?query=PRIVATE_ROUTE' })
  const { last } = await view()
  assert.deepEqual([last.reason, last.model, last.inputTokens, last.outputTokens], ['model_error', null, 21, null])
  assert.doesNotMatch(JSON.stringify(warnings) + await readFile(file, 'utf8'), /PRIVATE|Fix the failing test/)
  const ledger = new DigestBudget({ file })
  assert.deepEqual((await ledger.view(bank, { now: at })).last, last)
  assert.equal((await run(1)).reason, 'duplicate')
  assert.equal((await view()).used, 1)
})

test('An interrupted reservation survives a restart and late output cannot overwrite a newer turn', async t => {
  const started = Promise.withResolvers()
  const blocked = Promise.withResolvers()
  const { file, llm, run, view, memory } = await setupDigest(t, async function * () {
    started.resolve()
    await blocked.promise
    yield * scripted([lesson])()
  })
  const pending = run(1)
  await started.promise
  assert.equal((await view()).last.status, 'running')
  const restored = new DigestBudget({ file })
  assert.equal((await restored.view(bank, { now: at })).last.reason, 'interrupted')
  assert.equal((await restored.claim(bank, 'abc12345:1', { now: at })).reason, 'duplicate')
  llm.stream = scripted([lesson])
  assert.equal((await run(2)).saved, 1)
  blocked.resolve()
  assert.equal((await pending).reason, 'duplicates')
  assert.equal((await view()).last.turn, 2)
  assert.equal((await view()).last.saved, 1)
  assert.equal((await memory.view()).counts.candidate, 1)
})

test('Cancellation settles even for a noncooperative adapter, and never saves a late proposal', async t => {
  const controller = new AbortController()
  const release = Promise.withResolvers()
  const { run, view, memory } = await setupDigest(t, async function * () {
    controller.abort()
    await release.promise
    yield * scripted([lesson])()
  })
  const result = await run(1, { signal: controller.signal })
  release.resolve()
  assert.equal(result.reason, 'cancelled')
  assert.equal((await view()).used, 1)
  assert.equal((await memory.view()).counts.candidate, 0)
})

test('Reservation failure blocks dispatch, and receipt write failure preserves the paid reservation', async t => {
  const { digest, run, view, memory } = await setupDigest(t)
  const save = digest.budget.save.bind(digest.budget)
  digest.budget.save = async () => { throw new Error('disk full') }
  assert.equal((await run(1)).reason, 'ledger_write')
  assert.equal((await view()).used, 0)
  assert.equal((await view()).error, 'ledger_write')
  assert.equal((await memory.view()).counts.candidate, 0)
  digest.budget.save = async (...args) => {
    await save(...args)
    digest.budget.save = async () => { throw new Error('disk full') }
  }
  assert.equal((await run(2)).saved, 1)
  assert.equal((await view()).last.saved, 1)
  assert.equal((await view()).used, 1)
  assert.equal((await view()).error, 'ledger_write')
})

test('Partial saves report the real count and never activate the accepted item', async t => {
  const { run, view, memory } = await setupDigest(t, scripted([lesson, { ...lesson, text: 'Second item.' }]))
  const perform = memory.perform.bind(memory)
  memory.perform = (actor, input) => {
    if (input.text === 'Second item.') throw Object.assign(new Error(), { code: 'MEMORY_LIMIT' })
    return perform(actor, input)
  }
  await run(1)
  const { last } = await view()
  assert.deepEqual([last.status, last.reason, last.proposed, last.saved], ['failed', 'memory_full', 2, 1])
  assert.equal((await memory.view()).counts.active, 0)
})

test('Quoted JSON fields are redacted before sending tool arguments', () => {
  const events = completedTask()
  events[4].data.arguments = { password: 'dummy "quoted" example', api_key: 'dummy value', safe: 'ok' }
  const transcript = buildDigestTranscript(events)
  assert.doesNotMatch(transcript.text, /dummy|quoted/)
  assert.match(transcript.text, /"safe":"ok"/)
})

test('The 60 second deadline aborts a stalled call and consumes exactly one reservation', async t => {
  const deadline = new AbortController()
  t.mock.method(AbortSignal, 'timeout', ms => {
    assert.equal(ms, 60_000)
    return deadline.signal
  })
  const { run, view, memory } = await setupDigest(t, async function * ({ signal }) {
    deadline.abort()
    assert.equal(signal.aborted, true)
    yield { type: 'finish', reason: { kind: 'aborted' } }
  })
  const { status, reason } = await run(1)
  assert.deepEqual([status, reason], ['failed', 'timeout'])
  assert.equal((await view()).used, 1)
  assert.equal((await memory.view()).counts.candidate, 0)
})
