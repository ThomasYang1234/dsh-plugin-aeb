import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test, { after } from 'node:test'
import { apply, explicitRememberRequest, receipt, settings, warningCode } from '../src/index.js'
import { Worker } from '../src/worker.js'

// The adapter now also writes Studio display metadata and a safe timeline.
// Keep those effects out of the user's real DSH_HOME during the test run.
const adapterHome = await mkdtemp(join(tmpdir(), 'aeb-adapter-home-'))
process.env.DSH_HOME = adapterHome
after(() => rm(adapterHome, { recursive: true, force: true, maxRetries: 5 }))

const foreground = {
  kind: 'foreground', exitCode: 1, timedOut: false, aborted: false, signal: null,
  stdout: { text: 'Error', truncated: false }, stderr: { text: '', truncated: false },
}

test('Only complete foreground results can become observations', () => {
  const read = change => receipt({ isError: false, value: { ...foreground, ...change } }, 256)
  assert.deepEqual(read({}), { returncode: 1, output: '["Error",""]' })
  assert.equal(read({ exitCode: 0 }).returncode, 0)
  for (const change of [
    { timedOut: true }, { stopped: 'user' }, { aborted: true }, { signal: 'SIGTERM' },
    { exitCode: '1' }, { exitCode: null }, { kind: 'promoted' }, { kind: 'background' },
    { sandbox: { denied: true } }, { sandbox: { runnerFailed: true } },
    { stdout: { text: 'Error', truncated: true } }, { stdout: { text: 'x'.repeat(257), truncated: false } },
  ]) assert.equal(read(change), undefined)
  assert.equal(receipt({ isError: true, value: foreground }, 256), undefined)
  assert.equal(read({ stdout: { text: '  ', truncated: false } }).output, '')
  assert.equal(receipt({ value: foreground, meta: { aeb: { materialProgress: false } } }, 256).material_progress, false)
})

test('Explicit learning, fixed snapshot and model settings are validated', () => {
  assert.equal(settings().learning, 'off')
  for (const change of [
    { snapshot: 'M_000004', learning: 'retry' }, { snapshot: '..' }, { memory: '../' },
    { trace: 'false' }, { maxCalls: 0 }, { learning: 'deepseek' }, { enableLearning: true },
    { autoSummarize: 'true' }, { autoSummarizeMaxCalls: 0 }, { autoSummarizeMaxCalls: 51 },
    { autoSummarizeMaxChars: 1999 }, { autoSummarizeMaxChars: 50001 },
    { autoSummarizeMaxTokens: 127 }, { autoSummarizeMaxTokens: 4097 },
  ]) assert.throws(() => settings(change))
  assert.deepEqual(
    [settings().autoSummarize, settings().autoSummarizeMaxCalls, settings().autoSummarizeMaxChars, settings().autoSummarizeMaxTokens],
    [false, 3, 12000, 700],
  )
  assert.doesNotThrow(() => settings({ autoSummarize: true, autoSummarizeMaxCalls: 50, autoSummarizeMaxChars: 50000, autoSummarizeMaxTokens: 4096 }))
})

test('Worker failures become stable, content-free warning codes', () => {
  assert.equal(warningCode('cannot start configured Python'), 'python_unavailable')
  assert.equal(warningCode('bridge exited, check Python and requirements.txt'), 'bridge_exited')
  assert.equal(warningCode('AEB finish timeout'), 'timeout')
  assert.equal(warningCode('AEB request cancelled'), 'cancelled')
  assert.equal(warningCode('invalid AEB bridge JSON'), 'protocol')
  assert.equal(warningCode('ValueError'), 'python_error')
})

test('Only explicit memory requests grant active agent-authored remember', () => {
  for (const message of ['请记住：回答先给结论。', '以后都用 pnpm test。', 'Remember that I prefer terse answers.', "Please don't forget the release checklist."]) {
    assert.equal(explicitRememberRequest(message), true, message)
  }
  for (const message of ['帮我看看这个测试为什么失败。', 'What did we decide about the API?', '好啊，反正架子是我们 AEB 的就行']) {
    assert.equal(explicitRememberRequest(message), false, message)
  }
})

function fixture(config) {
  const handlers = {}
  const warnings = []
  const ctx = {
    on: (event, handler) => { handlers[event] = handler },
    effect: setup => { handlers.dispose = setup() },
    systemPrompt: { context: item => { handlers.advice = item.text } },
    tools: { guard: fn => { handlers.guard = fn } },
    logger: { info() {}, warn: msg => warnings.push(msg) },
  }
  apply(ctx, config)
  return { handlers, warnings }
}

test('An unavailable Python executable preserves the host permission decision', async () => {
  const { handlers, warnings } = fixture({ python: join(tmpdir(), 'missing-aeb-python') })
  const agent = { session: {} }
  const signal = new AbortController().signal
  const decision = { kind: 'enter', messages: [] }
  try {
    assert.equal(await handlers['agent/pre-step']({ agent, turn: 1, step: 1, messages: [], signal }, () => decision), decision)
    const gate = { kind: 'deny', reason: 'blocked by DSH' }
    assert.equal(await handlers['tools/pre-execute']({ agent, signal }, () => gate), gate)
    assert.ok(warnings.length)
    assert.equal(handlers.advice(agent), '')
  } finally {
    await handlers.dispose()
  }
})

test('Only a single direct foreground proposal reaches the binder, and ask stays ask', async () => {
  const memory = await mkdtemp(join(tmpdir(), 'aeb-test-'))
  const { handlers, warnings } = fixture({ memory })
  const agent = { session: {} }
  const signal = new AbortController().signal
  const exec = { agent, signal, name: 'pwsh', callId: 'a', token: {}, arguments: { command: 'echo 1' } }
  const start = async (step, ids) => {
    await handlers['agent/pre-step']({ agent, signal, messages: [], turn: 1, step }, () => ({ kind: 'enter' }))
    handlers['session/event'](agent.session, { type: 'assistant/message', data: {
      turn: 1, step, message: { content: ids.map(id => ({ id, type: 'tool-call' })) },
    } })
  }
  const ask = { kind: 'ask', reason: 'permission required' }
  const before = async (call, gate) => {
    assert.equal(await handlers['tools/pre-execute'](call, () => gate), gate)
    assert.equal(handlers.guard(call), undefined)
  }
  try {
    await start(1, ['a', 'b'])
    await before(exec, ask)
    await start(2, ['a'])
    for (const variant of [{ parent: {} }, { host: {} }, { name: 'read' }, { callId: 'wrong' },
      { arguments: { command: 'echo 1', run_in_background: true } }]) {
      await before({ ...exec, ...variant }, ask)
    }
    await before(exec, { kind: 'cancel' })
    await before(exec, { kind: 'deny', reason: 'denied' })
    await before(exec, ask)
    handlers['tools/result'](exec, { isError: true })
    handlers['session/event'](agent.session, { type: 'turn/end', data: { turn: 1, reason: { kind: 'completed' } } })
    await handlers.dispose()
    assert.deepEqual(warnings, [])
  } finally {
    await handlers.dispose()
    await rm(memory, { recursive: true, force: true, maxRetries: 5 })
    await rm(memory + '.aeb.lock', { force: true })
  }
})

test('Worker abort stops the isolated interpreter and rejects pending work', async () => {
  const worker = new Worker(settings())
  const controller = new AbortController()
  const call = worker.call('open', {}, controller.signal)
  controller.abort()
  await assert.rejects(call, /cancelled/)
  assert.ok(worker.closed)
})
