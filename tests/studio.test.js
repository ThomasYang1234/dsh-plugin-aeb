// AEB Studio data/API tests: real snapshots, real HTTP, isolated synthetic data.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createServer } from 'node:http'
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { ActivityLog } from '../src/activity.js'
import { listBanks, readBank, rememberWorkspace, studioPaths } from '../src/store.js'
import { createStudio, sessionAlias } from '../src/studio.js'

const root = fileURLToPath(new URL('..', import.meta.url))
const python = process.env.AEB_PYTHON || (process.platform === 'win32' ? 'python' : 'python3')
const server = join(root, 'bridge', 'server.py')

async function withTempHome(fn) {
  const scratch = await mkdtemp(join(tmpdir(), 'aeb-studio-test-'))
  const home = join(scratch, 'home')
  const paths = studioPaths(home)
  try { return await fn({ scratch, home, paths }) }
  finally { await rm(scratch, { recursive: true, force: true, maxRetries: 5 }) }
}

function config(overrides = {}) {
  return {
    python, memory: undefined, snapshot: undefined, learning: 'retry', model: undefined, trace: false,
    maxCalls: 8, timeoutMs: 15000, finishTimeoutMs: 300000, maxOutputChars: 65536,
    autoSummarize: false, autoSummarizeMaxCalls: 3, autoSummarizeMaxChars: 12000, autoSummarizeMaxTokens: 700,
    ...overrides,
  }
}

test('A committed AEB snapshot becomes a small, accurate Studio projection', async () => {
  await withTempHome(async ({ paths }) => {
    execFileSync(python, ['-IB', server, 'demo-store', paths.demo], { timeout: 30_000, windowsHide: true })
    const view = await readBank(paths.demo)
    assert.equal(view.snapshotId, 'M_000006')
    assert.equal(view.snapshotSequence, 6)
    assert.deepEqual(view.counts, { active: 1, candidate: 0, retired: 0, weakened: 0 })
    assert.equal(view.totalExperiences, 1)
    assert.deepEqual(view.stats, { support: 6, independentTasks: 6, evidence: 6, confidence: 0.83 })
    const [experience] = view.experiences
    assert.equal(experience.lifecycle, 'active')
    assert.equal(experience.supportCount, 6)
    assert.equal(experience.independentTaskCount, 6)
    assert.equal(experience.preferredAction, 'ADVISE')
    assert.match(experience.statement, /Before repeating a failed command/)
    assert.deepEqual(experience.escalation, { support: 6, tasks: 2, explicitViolation: true })
    assert.equal(experience.conditions.trigger.op, 'ALL')
    assert.deepEqual(experience.conditions.trigger.children, [{ op: 'PREDICATE', feature: 'task_phase', operator: 'EXISTS', value: null, temporal: 'current_decision' }])
    assert.equal(experience.conditions.violation.feature, 'failure_signal')
    assert.equal(experience.conditions.violation.operator, 'TRUE')
    assert.ok(!('raw_store' in experience))
    const catalog = await listBanks({ paths })
    assert.equal(catalog.banks.length, 1)
    assert.equal(catalog.banks[0].kind, 'demo')
    assert.equal(catalog.defaultBankId, catalog.banks[0].id)
  })
})

test('Workspace labels come from display metadata; a real bank is preferred to demo', async () => {
  await withTempHome(async ({ scratch, paths }) => {
    execFileSync(python, ['-IB', server, 'demo-store', paths.demo], { timeout: 30_000, windowsHide: true })
    const memory = join(paths.root, 'a1b2c3')
    await cp(paths.demo, memory, { recursive: true })
    const cwd = join(scratch, 'my-project')
    await rememberWorkspace(paths, { memory, cwd })
    const catalog = await listBanks({ paths })
    assert.equal(catalog.banks.length, 2)
    const workspace = catalog.banks.find(bank => bank.kind === 'workspace')
    assert.equal(workspace.label, 'my-project')
    assert.equal(workspace.location, cwd)
    assert.equal(catalog.defaultBankId, workspace.id)

    const damaged = join(paths.root, 'broken-bank')
    await mkdir(damaged)
    await writeFile(join(damaged, 'store_metadata.json'), '{broken', 'utf8')
    const withBroken = await listBanks({ paths })
    assert.equal(withBroken.banks.length, 3)
    const broken = withBroken.banks.find(bank => bank.path === damaged)
    assert.ok(broken.error)
    assert.equal(withBroken.banks.find(bank => bank.id === workspace.id).snapshotId, 'M_000006')
  })
})

test('Studio API creates one isolated demo, reports live state and sanitizes its timeline', async () => {
  await withTempHome(async ({ paths }) => {
    const live = new Map()
    const warnings = []
    const session = { id: 'private-full-session-id', header: {} }
    live.set(session, { turn: 2, step: 1, advice: 'private advice text', delivered: 'private advice text', checked: false, stopped: false, bankId: 'abcabcabcabc', sessionAlias: sessionAlias(session) })
    const studio = createStudio({ config: config(), live, logger: { warn: message => warnings.push(message) }, paths, version: 'test' })
    let serverInstance
    try {
      let overview = await studio.overview()
      assert.equal(overview.banks.length, 0)
      assert.equal(overview.selected, null)
      assert.equal(overview.defaultBankId, null)
      assert.equal(overview.version, 'test')
      assert.equal(overview.config.learning, 'retry')
      assert.equal(overview.config.autoSummarizeMaxCalls, 3)
      assert.equal(overview.live.length, 1)
      assert.equal(overview.live[0].delivered, true)
      assert.ok(!JSON.stringify(overview).includes('private-full-session-id'))
      assert.ok(!JSON.stringify(overview).includes('private advice text'))

      const created = await studio.ensureDemo()
      assert.equal(created.created, true)
      assert.equal(created.snapshotId, 'M_000006')
      assert.equal((await studio.ensureDemo()).created, false)
      overview = await studio.overview()
      assert.equal(overview.selected.kind, 'demo')
      assert.equal(overview.selected.experiences.length, 1)
      const bank = overview.selected.id

      studio.record({ kind: 'advice', bankId: bank, turn: 1, step: 3, session: 'abcd1234', snapshot: 'M_000005', command: 'PRIVATE_COMMAND', output: 'PRIVATE_OUTPUT' })
      studio.record({ kind: 'decision', bankId: bank, turn: 1, step: 3, session: 'abcd1234', tool: 'pwsh', effective: 'ENFORCE', reason: 'redirect_ready', vetoed: true, snapshot: 'M_000005', response: 'PRIVATE_RESPONSE' })
      studio.record({ kind: 'learned', bankId: bank, turn: 1, step: 4, session: 'abcd1234', snapshotBefore: 'M_000005', snapshotAfter: 'M_000006', acceptedMutations: 1, committed: true, providerFailures: 0 })
      studio.record({ kind: 'warning', bankId: bank, turn: 2, step: 1, session: 'abcd1234', code: 'bridge_exited', message: 'bridge exited, check Python and requirements.txt' })
      await studio.log.flush()
      const timeline = studio.snapshot()
      assert.equal(timeline.counters.decisions, 1)
      assert.equal(timeline.counters.enforced, 1)
      assert.equal(timeline.counters.advised, 1)
      assert.equal(timeline.counters.learned, 1)
      assert.equal(timeline.counters.warnings, 1)
      assert.ok(!JSON.stringify(timeline).includes('PRIVATE_'))
      assert.equal(timeline.events.find(event => event.kind === 'decision').reason, 'redirect_ready')
      const persisted = new ActivityLog(paths.activity)
      await persisted.ready
      assert.equal(persisted.snapshot().counters.enforced, 1)
      assert.equal(persisted.countersFor(bank).learned, 1)
      assert.equal(persisted.countersFor('000000000000').enforced, 0)

      serverInstance = createServer((request, response) => { void studio.handle(request, response) })
      await new Promise(resolve => serverInstance.listen(0, '127.0.0.1', resolve))
      const base = `http://127.0.0.1:${serverInstance.address().port}`
      const health = await fetch(base + '/aeb-api/health')
      assert.equal(health.status, 200)
      assert.equal(health.headers.get('cache-control'), 'no-store')
      assert.equal(health.headers.get('x-content-type-options'), 'nosniff')
      assert.deepEqual(await health.json(), { ok: true, version: 'test' })
      const response = await fetch(base + '/aeb-api/overview?bank=' + bank)
      assert.equal(response.status, 200)
      const payload = await response.json()
      assert.equal(payload.selected.id, bank)
      assert.equal(payload.activity[0].kind, 'warning')
      assert.equal(payload.activity[0].code, 'bridge_exited')
      assert.deepEqual(payload.counters, { decisions: 1, advised: 1, enforced: 1, learned: 1, warnings: 1 })
      assert.equal(payload.selected.experiences[0].supportCount, 6)
      assert.deepEqual(payload.controls, { learningPaused: false, autoSummarize: false, error: null })
      assert.match(payload.memoryBankId, /^[a-f0-9]{12}$/)
      assert.equal(payload.memoryAutoSummarize, false)
      const controlResponse = await fetch(base + '/aeb-api/control', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ bankId: bank, learningPaused: true }),
      })
      assert.equal(controlResponse.status, 200)
      assert.deepEqual(await controlResponse.json(), { ok: true, bankId: bank, learningPaused: true })
      assert.equal(await studio.isLearningPaused(bank), true)
      assert.equal((await (await fetch(base + '/aeb-api/overview?bank=' + bank)).json()).controls.learningPaused, true)
      const resumeResponse = await fetch(base + '/aeb-api/control', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ bankId: bank, learningPaused: false }),
      })
      assert.deepEqual(await resumeResponse.json(), { ok: true, bankId: bank, learningPaused: false })
      assert.equal(await studio.isLearningPaused(bank), false)
      const summaryOn = await fetch(base + '/aeb-api/control', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ bankId: payload.memoryBankId, autoSummarize: true }),
      })
      assert.equal(summaryOn.status, 200)
      assert.deepEqual(await summaryOn.json(), { ok: true, bankId: payload.memoryBankId, autoSummarize: true })
      assert.equal(await studio.isAutoSummarizeEnabled(payload.memoryBankId), true)
      const summaryOverview = await (await fetch(base + '/aeb-api/overview?bank=' + bank)).json()
      assert.equal(summaryOverview.memoryAutoSummarize, true)
      assert.equal(summaryOverview.controls.autoSummarize, false)
      const summaryOff = await fetch(base + '/aeb-api/control', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ bankId: payload.memoryBankId, autoSummarize: false }),
      })
      assert.deepEqual(await summaryOff.json(), { ok: true, bankId: payload.memoryBankId, autoSummarize: false })
      assert.equal(await studio.isAutoSummarizeEnabled(payload.memoryBankId), false)
      const badControl = await fetch(base + '/aeb-api/control', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ bankId: '../bad', learningPaused: 'yes' }),
      })
      assert.equal(badControl.status, 400)
      assert.deepEqual(await badControl.json(), { ok: false, error: 'MEMORY_INVALID_INPUT' })
      const missing = await fetch(base + '/aeb-api/missing')
      assert.equal(missing.status, 404)
      const wrongMethod = await fetch(base + '/aeb-api/overview', { method: 'POST' })
      assert.equal(wrongMethod.status, 405)
      const demoResponse = await fetch(base + '/aeb-api/demo', { method: 'POST' })
      assert.deepEqual(await demoResponse.json(), { created: false, bankId: bank, snapshotId: 'M_000006' })
      assert.deepEqual(warnings, [])
    } finally {
      if (serverInstance) await new Promise(resolve => serverInstance.close(resolve))
      await studio.dispose()
    }
  })
})

test('Timeline is bounded and contains only permitted scalar fields', async () => {
  await withTempHome(async ({ paths }) => {
    const log = new ActivityLog(paths.activity, { limit: 4 })
    await log.ready
    log.record({ kind: 'advice', bankId: 'otherbank000', turn: 1, step: 1 })
    for (let index = 0; index < 6; index++) {
      log.record({ kind: 'decision', bankId: 'abcabcabcabc', turn: index, step: 1, vetoed: index % 2 === 0, effective: 'ENFORCE', extra: { nested: 'secret' }, message: 'x'.repeat(1000) })
    }
    await log.flush()
    const snapshot = log.snapshot()
    assert.equal(snapshot.events.length, 4)
    assert.deepEqual(snapshot.events.map(event => event.turn), [2, 3, 4, 5])
    assert.equal(snapshot.counters.decisions, 6)
    assert.equal(snapshot.counters.enforced, 3)
    assert.equal(log.countersFor('abcabcabcabc').decisions, 6)
    assert.equal(log.countersFor('abcabcabcabc').advised, 0)
    assert.equal(log.countersFor('otherbank000').advised, 1)
    assert.ok(!JSON.stringify(snapshot).includes('nested'))
    assert.ok(snapshot.events[0].id && snapshot.events[0].time)
    const loaded = new ActivityLog(paths.activity)
    await loaded.ready
    assert.equal(loaded.snapshot().events.length, 4)
    assert.equal(loaded.snapshot().counters.decisions, 6)
    assert.equal(loaded.countersFor('otherbank000').advised, 1)
    // A bounded v1 timeline has no per-bank map yet; loading backfills it from events.
    const legacyPath = join(paths.meta, 'legacy-activity.json')
    await writeFile(legacyPath, JSON.stringify({
      version: 1, counters: { decisions: 1, advised: 0, enforced: 1, learned: 0, warnings: 0 },
      events: [{ id: 'legacy', time: '2026-01-01T00:00:00.000Z', kind: 'decision', bankId: 'legacybank01', vetoed: true, decisions: 1 }],
    }), 'utf8')
    const legacy = new ActivityLog(legacyPath)
    await legacy.ready
    assert.equal(legacy.countersFor('legacybank01').enforced, 1)
    assert.equal(legacy.countersFor('otherbank000').advised, 0)
  })
})

test('Studio HTTP memory actions share the service, scope data and support undo/export', async () => {
  await withTempHome(async ({ scratch, paths }) => {
    const live = new Map()
    const studio = createStudio({ config: config(), live, logger: { warn() {} }, paths, version: 'test' })
    await studio.memory.noteWorkspace(scratch)
    const serverInstance = createServer((request, response) => { void studio.handle(request, response) })
    try {
      await new Promise(resolve => serverInstance.listen(0, '127.0.0.1', resolve))
      const base = `http://127.0.0.1:${serverInstance.address().port}`
      const post = async (body, raw = false) => {
        const response = await fetch(base + '/aeb-api/memory', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: raw ? body : JSON.stringify(body),
        })
        return { status: response.status, json: await response.json() }
      }
      const remembered = await post({ action: 'remember', workspace: scratch, text: '回答先给结论。', kind: 'preference', pinned: true, tags: ['style'] })
      assert.equal(remembered.status, 200)
      assert.equal(remembered.json.ok, true)
      assert.equal(remembered.json.record.status, 'active')
      assert.equal(remembered.json.record.workspace, resolve(scratch))
      assert.equal(remembered.json.memory.counts.active, 1)
      const id = remembered.json.record.id

      const overview = await (await fetch(base + '/aeb-api/overview')).json()
      assert.equal(overview.version, 'test')
      assert.equal(overview.memory.counts.active, 1)
      assert.equal(overview.memory.records[0].id, id)

      const proposed = await studio.memory.perform({ surface: 'agent', workspace: scratch, session: 'abc12345' }, { action: 'propose', text: '建议先检查环境。', kind: 'workflow', evidence: '上次忽略了环境' })
      assert.equal(proposed.record.status, 'candidate')
      const afterProposal = await (await fetch(base + '/aeb-api/overview')).json()
      assert.equal(afterProposal.memory.counts.candidate, 1)
      const approved = await post({ action: 'approve', id: proposed.record.id, workspace: scratch })
      assert.equal(approved.status, 200)
      assert.equal(approved.json.record.status, 'active')

      const updated = await post({ action: 'update', id, pinned: false, text: '先给结论，再补充理由。', workspace: scratch })
      assert.equal(updated.status, 200)
      assert.equal(updated.json.record.pinned, false)
      assert.equal(updated.json.record.text, '先给结论，再补充理由。')

      const forgot = await post({ action: 'forget', id, workspace: scratch })
      assert.equal(forgot.json.record.status, 'archived')
      assert.equal(forgot.json.memory.records.some(item => item.id === id), false)
      const undone = await post({ action: 'undo', workspace: scratch })
      assert.equal(undone.json.undone, 'forget')
      assert.equal(undone.json.record.status, 'active')
      assert.equal(undone.json.record.text, '先给结论，再补充理由。')

      const exportedResponse = await fetch(base + '/aeb-api/memory/export')
      assert.equal(exportedResponse.status, 200)
      const exported = await exportedResponse.json()
      assert.equal(exported.format, 'aeb.memory.export.v1')
      assert.equal(exported.memories.length, 2)

      const badJson = await post('{broken', true)
      assert.equal(badJson.status, 400)
      assert.deepEqual(badJson.json, { ok: false, error: 'MEMORY_INVALID_INPUT' })
      const invalid = await post({ action: 'remember', text: '   ', workspace: scratch })
      assert.equal(invalid.status, 400)
      assert.deepEqual(invalid.json, { ok: false, error: 'MEMORY_TEXT_REQUIRED' })
      const agentOnly = await post({ action: 'propose', text: 'not allowed from UI', workspace: scratch })
      assert.equal(agentOnly.status, 400)
      assert.deepEqual(agentOnly.json, { ok: false, error: 'MEMORY_AGENT_ONLY' })
      const wrongMethod = await fetch(base + '/aeb-api/memory/export', { method: 'POST' })
      assert.equal(wrongMethod.status, 405)
    } finally {
      await new Promise(resolve => serverInstance.close(resolve))
      await studio.dispose()
    }
  })
})

test('Manifest advertises a DSH client half and every declared resource exists', async () => {
  const manifest = JSON.parse(await readFile(join(root, 'package.json'), 'utf8'))
  assert.equal(manifest.version, '0.7.0')
  assert.equal(manifest.exports['./client'], './src/client.js')
  assert.ok(manifest.files.includes('src'))
  assert.ok(manifest.files.includes('locale/*.json'))
  assert.ok(manifest.files.includes('icon.svg'))
  assert.deepEqual(manifest.dsh.client.platform, 'web')
  assert.equal(manifest.dsh.client.immediately, true)
  assert.ok(manifest.engines.dsh)
  const client = await readFile(join(root, 'src/client.js'), 'utf8')
  assert.match(client, /window\.__ModuleLoader__\.load\(\{/)
  assert.match(client, /id: 'dsh-plugin-aeb'/)
  assert.match(client, /ctx\.slots\.inject\('main'/)
  assert.match(client, /ctx\.slots\.inject\('sidebar\.panellist'/)
  assert.doesNotMatch(client, /require\(['"]@deepseek-ai\//)
  assert.doesNotMatch(client, /document\.body|innerHTML/)
  for (const file of ['icon.svg', 'locale/en.json', 'locale/zh.json', 'cordis.patch.yml']) {
    assert.ok((await readFile(join(root, file))).byteLength > 0, file)
  }
})

test('The overview exposes only the current workspace digest, independent of the selected Binder bank', async () => {
  await withTempHome(async ({ paths, scratch }) => {
    const studio = createStudio({ config: config({ autoSummarizeMaxCalls: 1 }), paths, live: new Map() })
    const http = createServer(studio.handle)
    await new Promise(resolve => http.listen(0, '127.0.0.1', resolve))
    try {
      const { bankId } = await studio.ensureDemo()
      const url = 'http://127.0.0.1:' + http.address().port + '/aeb-api/overview?bank=' + bankId
      const get = async () => (await fetch(url)).json()
      studio.memory.setCurrentWorkspace(join(scratch, 'a'))
      const before = await get()
      assert.equal(before.selected.id, bankId)
      assert.notEqual(before.memoryBankId, bankId)
      assert.equal(before.memoryDigest.last, null)
      const id = before.memoryBankId
      const ticket = studio.digestBudget.begin(id)
      await studio.digestBudget.claim(id, 'abc12345:1')
      await studio.digestBudget.finish(id, ticket, { status: 'completed', at: Date.now(), saved: 1,
        session: 'abc12345', turn: 1, reserved: true, provider: 'offline', model: 'script', raw: 'HIDDEN' })
      const data = await get()
      assert.equal(data.memoryDigest.used, 1)
      assert.equal(data.memoryDigest.limit, 1)
      assert.ok(data.memoryDigest.availableAt > Date.now())
      assert.equal(data.memoryDigest.last.saved, 1)
      assert.equal(data.memoryAutoSummarize, false, 'A stored receipt must not enable auto-summary')
      assert.doesNotMatch(JSON.stringify(data.memoryDigest), /HIDDEN|seen|calls/)
      studio.memory.setCurrentWorkspace(join(scratch, 'b'))
      const other = await get()
      assert.equal(other.memoryDigest.last, null)
      assert.equal(other.memoryDigest.used, 0)
    } finally {
      await new Promise(resolve => http.close(resolve))
      await studio.dispose()
    }
  })
})

test('The client loads both dictionaries and renders matching digest and provenance fields', async () => {
  const { runInNewContext } = await import('node:vm')
  const dictionaries = {}
  const slots = {}
  // Run the actual client entry with a minimal slot host. Render only static digest components.
  const h = (type, props, ...children) => ({ type, props: props || {}, children })
  const react = { createElement: h, useEffect() {}, useCallback: f => f, useMemo: f => f(),
    useState: value => [value, () => {}], useRef: current => ({ current }) }
  const loader = { load({ factory }) {
    factory(() => react).apply({
      effect: fn => fn(), locale: { register: (_, locale, dict) => { dictionaries[locale] = dict }, bind: () => key => key },
      slots: { inject: (_, fn) => fn(), register: ({ name }, component) => { slots[name] = component } },
    })
  } }
  runInNewContext(await readFile(join(root, 'src/client.js'), 'utf8'), { window: { __ModuleLoader__: loader } })
  assert.ok(slots.main)
  assert.ok(slots['sidebar.panellist'])
  assert.deepEqual(Object.keys(dictionaries.en).sort(), Object.keys(dictionaries.zh).sort())
  const params = text => (text.match(/\{\w+\}/g) || []).sort()
  for (const key of Object.keys(dictionaries.en)) {
    assert.deepEqual(params(dictionaries.en[key]), params(dictionaries.zh[key]), key)
  }
  const collect = value => {
    if (Array.isArray(value)) return value.map(collect).join(' ')
    if (typeof value === 'function') return ''
    if (value == null || typeof value === 'boolean') return ''
    if (typeof value !== 'object') return String(value)
    if (typeof value.type === 'function') {
      if (!['MemoryWorkspace', 'AutoDigestCard', 'DigestReceipt', 'DigestFields', 'CandidateCard', 'DigestSource']
        .includes(value.type.name)) return ''
      return collect(value.type(value.props))
    }
    return collect(value.children)
  }
  const source = { via: 'digest', session: '1234abcd', turn: 4,
    digest: { provider: 'offline', model: 'script', transcriptHash: 'a'.repeat(24) } }
  const data = { memoryBankId: 'c'.repeat(12), memoryAutoSummarize: false, memory: { records: [
    { id: 'x', status: 'candidate', text: 'Review', kind: 'fact', source, evidence: 'Observed' },
    { id: 'y', status: 'candidate', text: 'Legacy', kind: 'fact', source: { via: 'digest' } },
  ] }, memoryDigest: { used: 1, limit: 3, last: {
    at: Date.now(), status: 'failed', reserved: true, reason: 'invalid_response', turn: 4,
    session: '1234abcd', provider: 'offline', model: 'script', proposed: 0, saved: 0, inputTokens: 42, outputTokens: 17,
  } } }
  for (const dict of [dictionaries.en, dictionaries.zh]) {
    let first = true
    react.useState = value => [first ? (first = false, data) : value, () => {}]
    const t = (key, args) => {
      assert.ok(dict[key], key)
      return dict[key].replace(/\{(\w+)\}/g, (_, k) => args[k])
    }
    // Hooks are captured in factory(), so mount a fresh instance for each locale.
    runInNewContext(await readFile(join(root, 'src/client.js'), 'utf8'), { window: { __ModuleLoader__: loader } })
    const output = collect(slots.main({ t }))
    for (const text of ['1234abcd', 'a'.repeat(24), '1 / 3', '42 / 17', 'offline', 'script',
      dict['memory.digest.reason.invalid_response'], dict['memory.digest.trust'], dict['memory.digest.unavailable']]) {
      assert.ok(output.includes(text), text)
    }
  }
})
