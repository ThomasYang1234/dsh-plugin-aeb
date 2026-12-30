// AEB Memory governance, redaction, persistence and contextual recall tests.
import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import test from 'node:test'
import { MAX_MEMORIES, MEMORY_TEXT_LIMIT, MemoryError, MemoryService, memoryTokens, sanitizeMemoryText } from '../src/memory.js'

async function withService(fn) {
  const dir = await mkdtemp(join(tmpdir(), 'aeb-memory-test-'))
  const cwdA = join(dir, 'project-a')
  const cwdB = join(dir, 'project-b')
  const file = join(dir, 'memory.json')
  const service = new MemoryService({ file, workspace: cwdA })
  await service.ready
  await service.noteWorkspace(cwdA)
  try { await fn({ service, dir, cwdA: resolve(cwdA), cwdB: resolve(cwdB), file }) }
  finally { await rm(dir, { recursive: true, force: true, maxRetries: 5 }) }
}

const ui = { surface: 'ui' }
const agent = { surface: 'agent' }
const expectCode = (promise, code) => assert.rejects(promise, error => error instanceof MemoryError && error.code === code)

test('Credential shapes are redacted before memory text reaches disk', async () => {
  const result = sanitizeMemoryText('部署时用 api_key=sk-1234567890abcdefghijklmnopqrstuv 和 password: hunter2secret，不要提交。')
  assert.equal(result.redacted, true)
  assert.ok(!result.text.includes('1234567890abcdef'))
  assert.ok(!result.text.includes('hunter2secret'))
  assert.match(result.text, /REDACTED/)
  assert.deepEqual(sanitizeMemoryText('回答先给结论。'), { text: '回答先给结论。', redacted: false })
  await withService(async ({ service, file, cwdA }) => {
    const saved = await service.perform(ui, { action: 'remember', text: '我的密钥是 sk-1234567890abcdefghijklmnopqrstuv', kind: 'fact' })
    assert.equal(saved.redacted, true)
    assert.ok(!saved.record.text.includes('1234567890abcdef'))
    const raw = await readFile(file, 'utf8')
    assert.ok(!raw.includes('1234567890abcdef'))
    assert.equal(saved.record.workspace, cwdA)
  })
})

test('Explicit memories are active and persisted; agent proposals wait for user approval', async () => {
  await withService(async ({ service, cwdA, cwdB, file }) => {
    const pinned = await service.perform({ surface: 'agent', workspace: cwdA, session: 'abc12345' }, {
      action: 'remember', text: '回答先给结论，再解释理由。', kind: 'preference', pinned: true, tags: ['style', '中文'],
    })
    assert.equal(pinned.record.status, 'active')
    assert.equal(pinned.record.pinned, true)
    assert.equal(pinned.record.source.via, 'agent')
    assert.equal(pinned.record.source.session, 'abc12345')
    await service.perform(ui, { action: 'remember', text: '运行这个项目的测试用 pnpm test。', kind: 'convention', tags: ['testing'] })
    await service.perform(ui, { action: 'remember', text: '我常驻杭州，回答时间尽量用北京时间。', kind: 'fact', scope: 'global' })
    const candidate = await service.perform(agent, { action: 'propose', text: '部署前必须先运行数据库迁移。', kind: 'pitfall', evidence: '上一次部署因忘记迁移失败', workspace: cwdA })
    assert.equal(candidate.record.status, 'candidate')
    assert.equal(candidate.record.pinned, false)

    const view = await service.view()
    assert.deepEqual(view.counts, { active: 3, workspaceActive: 2, globalActive: 1, candidate: 1, archived: 0, pinned: 1 })
    assert.equal(view.records.length, 4)
    assert.equal(view.canUndo, true)

    await expectCode(service.perform(agent, { action: 'approve', id: candidate.record.id }), 'MEMORY_USER_ONLY')
    await expectCode(service.perform(agent, { action: 'reject', id: candidate.record.id }), 'MEMORY_USER_ONLY')
    const activeBefore = service.recall(cwdA, '帮我部署数据库迁移').ids
    assert.ok(!activeBefore.includes(candidate.record.id), 'candidate must never be recalled')
    const approved = await service.perform(ui, { action: 'approve', id: candidate.record.id })
    assert.equal(approved.record.status, 'active')
    const recalledAfter = service.recall(cwdA, '帮我部署数据库迁移')
    assert.ok(recalledAfter.text.includes('AEB_MEMORY_CONTEXT'))
    assert.ok(recalledAfter.text.includes('部署前必须先运行数据库迁移'))
    assert.ok(recalledAfter.text.includes('回答先给结论'))

    const reloaded = new MemoryService({ file, workspace: cwdB })
    await reloaded.ready
    assert.equal(reloaded.currentWorkspace, cwdA, 'last used workspace is restored from the store')
    const again = await reloaded.view()
    assert.equal(again.counts.active, 4)
    assert.equal(again.records.find(item => item.id === pinned.record.id).pinned, true)
  })
})

test('Recall respects workspace scope, relevance, pinning and secret-free usage accounting', async () => {
  await withService(async ({ service, cwdA, cwdB }) => {
    const pinned = await service.perform(ui, { action: 'remember', text: '回答先给结论。', kind: 'preference', pinned: true })
    const test = await service.perform(ui, { action: 'remember', text: '运行测试使用 pnpm test。', kind: 'convention' })
    const db = await service.perform(ui, { action: 'remember', text: '这个项目用 SQLite 存本地数据。', kind: 'decision' })
    const global = await service.perform(ui, { action: 'remember', text: '我的城市是杭州。', kind: 'fact', scope: 'global' })
    const other = await service.perform(ui, { action: 'remember', text: '另一个项目用 pnpm test 和 SQLite。', kind: 'convention', workspace: cwdB, scope: 'workspace' })
    const candidate = await service.perform({ surface: 'agent', workspace: cwdA }, { action: 'propose', text: '不要删除数据库文件。', kind: 'pitfall' })

    const relevant = service.recall(cwdA, '运行测试时数据库好慢，帮我看下。')
    assert.ok(relevant.ids.includes(pinned.record.id))
    assert.ok(relevant.ids.includes(test.record.id))
    assert.ok(relevant.ids.includes(db.record.id))
    assert.ok(!relevant.ids.includes(global.record.id), 'unrelated fact is not injected')
    assert.ok(!relevant.ids.includes(other.record.id), 'other workspace convention is invisible')
    assert.ok(!relevant.ids.includes(candidate.record.id), 'candidate is invisible')
    assert.match(relevant.text, /pinned \/]|pinned/)
    assert.doesNotMatch(relevant.text, /另一个项目/)
    assert.doesNotMatch(relevant.text, /不要删除数据库/)

    const otherWorkspace = service.recall(cwdB, '我在杭州，测试和 SQLite 怎么配置？')
    assert.ok(otherWorkspace.ids.includes(global.record.id))
    assert.ok(!otherWorkspace.ids.includes(pinned.record.id))
    assert.ok(!otherWorkspace.ids.includes(test.record.id))

    const empty = service.recall(cwdA, '完全无关的问候')
    assert.ok(empty.ids.includes(pinned.record.id), 'pinned memories are recalled even without keyword overlap')
    assert.ok(!empty.ids.includes(db.record.id), 'ordinary decisions require relevance')
    assert.ok(empty.ids.includes(test.record.id), 'a workspace convention is a standing preference')

    await service.markUsed([pinned.record.id, db.record.id])
    let view = await service.view()
    assert.equal(view.totalUseCount, 2)
    assert.equal(view.records.find(item => item.id === pinned.record.id).useCount, 1)
    assert.ok(view.records.find(item => item.id === pinned.record.id).lastUsedAt)
    assert.ok(memoryTokens('测试 SQLite 数据库').has('数据'))
  })
})

test('Edit, pin, forget and undo are serialized, auditable and reversible', async () => {
  await withService(async ({ service, file }) => {
    const added = await service.perform(ui, { action: 'remember', text: '旧内容', kind: 'fact' })
    const id = added.record.id
    const updated = await service.perform({ surface: 'agent', workspace: service.currentWorkspace }, {
      action: 'update', id, text: '新内容：测试用 node --test', kind: 'convention', pinned: true, tags: 'testing, node',
    })
    assert.equal(updated.record.text, '新内容：测试用 node --test')
    assert.equal(updated.record.kind, 'convention')
    assert.equal(updated.record.pinned, true)
    assert.deepEqual(updated.record.tags, ['testing', 'node'])
    const global = await service.perform(ui, { action: 'update', id, scope: 'global' })
    assert.equal(global.record.scope, 'global')
    assert.equal(global.record.workspace, null)

    const forgotten = await service.perform(ui, { action: 'forget', id })
    assert.equal(forgotten.record.status, 'archived')
    assert.equal(forgotten.record.archivedReason, 'forgotten')
    assert.equal(service.recall(service.currentWorkspace, '测试 node').ids.length, 0)
    assert.ok(!(await service.view()).records.some(item => item.id === id))
    assert.equal((await service.view()).counts.archived, 1)

    const undoneForget = await service.perform(ui, { action: 'undo' })
    assert.equal(undoneForget.undone, 'forget')
    assert.equal(undoneForget.record.status, 'active')
    assert.equal(undoneForget.record.scope, 'global')
    const undoneScope = await service.perform(ui, { action: 'undo' })
    assert.equal(undoneScope.undone, 'update')
    assert.equal(undoneScope.record.scope, 'workspace')
    assert.equal(undoneScope.record.pinned, true)
    const undonePinned = await service.perform(ui, { action: 'undo' })
    assert.equal(undonePinned.undone, 'update')
    assert.equal(undonePinned.record.pinned, false)
    assert.equal(undonePinned.record.text, '旧内容')

    const disk = JSON.parse(await readFile(file, 'utf8'))
    assert.equal(disk.version, 1)
    assert.equal(disk.memories.length, 1)
    assert.equal(disk.history.length, 1)
    await expectCode(service.perform(agent, { action: 'undo' }), 'MEMORY_USER_ONLY')
    const rejected = await service.perform(ui, { action: 'undo' })
    assert.equal(rejected.undone, 'remember')
    assert.equal((await service.view()).records.length, 0)
    await expectCode(service.perform(ui, { action: 'undo' }), 'MEMORY_NOTHING_TO_UNDO')

    const exported = await service.exportData()
    assert.equal(exported.format, 'aeb.memory.export.v1')
    assert.ok(Array.isArray(exported.memories))
    assert.ok(!('history' in exported))
  })
})

test('Recall can be paused per active memory without forgetting it or counting hidden use', async () => {
  await withService(async ({ service, file, cwdA }) => {
    const pinned = await service.perform(ui, { action: 'remember', text: '回答先给结论。', kind: 'preference', pinned: true })
    const convention = await service.perform(ui, { action: 'remember', text: '这个项目测试用 pnpm test。', kind: 'convention' })
    const both = service.recall(cwdA, '运行项目测试')
    assert.ok(both.ids.includes(pinned.record.id) && both.ids.includes(convention.record.id))

    await expectCode(service.perform(agent, { action: 'pauseRecall', id: pinned.record.id }), 'MEMORY_USER_ONLY')
    const paused = await service.perform(ui, { action: 'pauseRecall', id: pinned.record.id })
    assert.equal(paused.record.recallPaused, true)
    assert.equal(paused.record.status, 'active')
    assert.equal(paused.record.pinned, true, 'pausing recall does not discard the user’s pin preference')
    const withoutPinned = service.recall(cwdA, '运行项目测试')
    assert.ok(!withoutPinned.ids.includes(pinned.record.id))
    assert.ok(withoutPinned.ids.includes(convention.record.id))
    assert.doesNotMatch(withoutPinned.text, /回答先给结论/)

    await service.markUsed([pinned.record.id, convention.record.id])
    let view = await service.view()
    assert.equal(view.records.find(item => item.id === pinned.record.id).useCount, 0)
    assert.equal(view.records.find(item => item.id === convention.record.id).useCount, 1)
    assert.equal(view.counts.active, 2)
    assert.equal(view.records.find(item => item.id === pinned.record.id).recallPaused, true)

    const reloaded = new MemoryService({ file, workspace: cwdA })
    await reloaded.ready
    assert.equal(reloaded.recall(cwdA, '运行项目测试').ids.includes(pinned.record.id), false)
    await reloaded.markUsed([pinned.record.id])
    assert.equal((await reloaded.view()).records.find(item => item.id === pinned.record.id).useCount, 0)

    const resumed = await reloaded.perform(ui, { action: 'resumeRecall', id: pinned.record.id })
    assert.equal(resumed.record.recallPaused, false)
    assert.ok(reloaded.recall(cwdA, '运行项目测试').ids.includes(pinned.record.id))
    const undoneResume = await reloaded.perform(ui, { action: 'undo' })
    assert.equal(undoneResume.undone, 'resumeRecall')
    assert.equal(undoneResume.record.recallPaused, true)
    await reloaded.perform(ui, { action: 'resumeRecall', id: pinned.record.id })
    assert.ok(reloaded.recall(cwdA, '运行项目测试').ids.includes(pinned.record.id))
  })
})

test('Input validation and user-only approval behave explicitly', async () => {
  await withService(async ({ service }) => {
    await expectCode(service.perform(ui, { action: 'remember', text: '   ' }), 'MEMORY_TEXT_REQUIRED')
    await expectCode(service.perform(ui, { action: 'remember', text: 'a'.repeat(MEMORY_TEXT_LIMIT + 1) }), 'MEMORY_TEXT_TOO_LONG')
    await expectCode(service.perform(ui, { action: 'remember', text: '有效内容', kind: 'secret' }), 'MEMORY_INVALID_KIND')
    await expectCode(service.perform(ui, { action: 'remember', text: '有效内容', scope: 'everywhere' }), 'MEMORY_INVALID_SCOPE')
    await expectCode(service.perform(ui, { action: 'remember', text: '有效内容', tags: ['1', '2', '3', '4', '5', '6'] }), 'MEMORY_TOO_MANY_TAGS')
    await expectCode(service.perform(agent, { action: 'approve', id: 'mem_doesnotexist' }), 'MEMORY_USER_ONLY')
    const candidate = await service.perform(agent, { action: 'propose', text: '可能采用的约定', kind: 'convention' })
    assert.equal(candidate.record.status, 'candidate')
    assert.equal(service.recall(service.currentWorkspace, '约定').ids.length, 0)
    await expectCode(service.perform(ui, { action: 'pauseRecall', id: candidate.record.id }), 'MEMORY_NOT_ACTIVE')
    await expectCode(service.perform(agent, { action: 'resumeRecall', id: candidate.record.id }), 'MEMORY_USER_ONLY')
  })
})

test('Candidates can be refined before approval and stay pending until enabled', async () => {
  await withService(async ({ service }) => {
    const proposed = await service.perform(agent, {
      action: 'propose', text: 'commit 前运行 test。', kind: 'workflow', evidence: '原始观察',
    })
    assert.equal(proposed.record.status, 'candidate')
    const edited = await service.perform(ui, {
      action: 'update', id: proposed.record.id, text: '提交前运行 pnpm test。', kind: 'convention',
      tags: ['testing'], evidence: '用户补充：仓库使用 pnpm。',
    })
    assert.equal(edited.record.status, 'candidate')
    assert.equal(edited.record.text, '提交前运行 pnpm test。')
    assert.equal(edited.record.kind, 'convention')
    assert.deepEqual(edited.record.tags, ['testing'])
    assert.equal(edited.record.evidence, '用户补充：仓库使用 pnpm。')
    let view = await service.view()
    assert.equal(view.counts.active, 0)
    assert.equal(view.counts.candidate, 1)
    assert.equal(service.recall(service.currentWorkspace, '提交前运行 pnpm test').ids.length, 0)
    const approved = await service.perform(ui, { action: 'approve', id: edited.record.id })
    assert.equal(approved.record.status, 'active')
    assert.equal(approved.record.text, '提交前运行 pnpm test。')
    view = await service.view()
    assert.equal(view.counts.active, 1)
    assert.equal(view.counts.candidate, 0)
  })
})

test('Rejected proposals stay archived and cannot be recalled; invalid ids are rejected', async () => {
  await withService(async ({ service }) => {
    const candidate = await service.perform(agent, { action: 'propose', text: '建议不要保存这条。', kind: 'preference' })
    const rejected = await service.perform(ui, { action: 'reject', id: candidate.record.id })
    assert.equal(rejected.record.status, 'archived')
    assert.equal(rejected.record.archivedReason, 'rejected')
    assert.equal(service.recall(service.currentWorkspace, '建议不要保存这条').ids.length, 0)
    await expectCode(service.perform(ui, { action: 'approve', id: candidate.record.id }), 'MEMORY_NOT_CANDIDATE')
    await expectCode(service.perform(ui, { action: 'update', id: 'mem_notfound' }), 'MEMORY_NOT_FOUND')
    await expectCode(service.perform(ui, { action: 'update', id: candidate.record.id }), 'MEMORY_ARCHIVED')
    await expectCode(service.perform(ui, { action: 'delete', id: candidate.record.id }), 'MEMORY_UNKNOWN_ACTION')
  })
})

test('Store never exceeds the bounded active + candidate capacity', async () => {
  await withService(async ({ service, file }) => {
    // Use a tiny isolated service with the real cap by writing a near-capacity fixture.
    const { writeFile } = await import('node:fs/promises')
    const items = Array.from({ length: MAX_MEMORIES }, (_, index) => ({ id: 'mem_' + String(index).padStart(12, '0'), text: '记忆 ' + index, status: 'active', scope: 'global', workspace: null, kind: 'fact', pinned: false, tags: [], createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z', useCount: 0, lastUsedAt: null }))
    await writeFile(file, JSON.stringify({ version: 1, memories: items, history: [] }), 'utf8')
    const full = new MemoryService({ file })
    await full.ready
    await expectCode(full.perform(ui, { action: 'remember', text: '再来一条' }), 'MEMORY_LIMIT')
    // Archived records do not count against the limit.
    items[0].status = 'archived'; items[0].archivedReason = 'forgotten'
    await writeFile(file, JSON.stringify({ version: 1, memories: items, history: [] }), 'utf8')
    const freed = new MemoryService({ file })
    await freed.ready
    const added = await freed.perform(ui, { action: 'remember', text: '释放后新增的一条', scope: 'global' })
    assert.equal(added.record.status, 'active')
  })
})

test('Workbench view and counters are current-project plus global, and edits never move a memory accidentally', async () => {
  await withService(async ({ service, cwdA, cwdB }) => {
    const a = await service.perform(ui, { action: 'remember', text: 'A 项目约定', kind: 'convention', scope: 'workspace' })
    const other = await service.perform(ui, { action: 'remember', text: 'B 项目约定', kind: 'convention', scope: 'workspace', workspace: cwdB })
    const global = await service.perform(ui, { action: 'remember', text: '全局偏好', kind: 'preference', scope: 'global' })
    let view = await service.view()
    assert.deepEqual(view.counts, { active: 2, workspaceActive: 1, globalActive: 1, candidate: 0, archived: 0, pinned: 0 })
    assert.deepEqual(new Set(view.records.map(item => item.id)), new Set([a.record.id, global.record.id]))
    assert.ok(!view.records.some(item => item.id === other.record.id))

    // This is the payload the UI sends while editing within A's project; its current workspace
    // is now B, but leaving scope unchanged must not move A's record to B.
    const updated = await service.perform(ui, {
      action: 'update', id: a.record.id, text: 'A 项目约定（已编辑）', kind: 'convention', scope: 'workspace', workspace: cwdB,
    })
    assert.equal(updated.record.workspace, cwdA)
    const stillOther = await service.perform(ui, { action: 'update', id: other.record.id, scope: 'workspace', workspace: cwdA })
    assert.equal(stillOther.record.workspace, cwdB)

    await service.noteWorkspace(cwdB)
    view = await service.view()
    assert.deepEqual(view.counts, { active: 2, workspaceActive: 1, globalActive: 1, candidate: 0, archived: 0, pinned: 0 })
    assert.deepEqual(new Set(view.records.map(item => item.id)), new Set([other.record.id, global.record.id]))
    assert.equal(service.recall(cwdB, 'A 项目约定').ids.includes(a.record.id), false)
    assert.equal(service.recall(cwdB, 'B 项目约定').ids.includes(other.record.id), true)

    // Changing an explicitly global record to workspace targets the chosen active workspace.
    const moved = await service.perform(ui, { action: 'update', id: global.record.id, scope: 'workspace', workspace: cwdB })
    assert.equal(moved.record.scope, 'workspace')
    assert.equal(moved.record.workspace, cwdB)
    view = await service.view()
    assert.equal(view.counts.active, 2)
    assert.equal(view.counts.workspaceActive, 2)
    assert.equal(view.counts.globalActive, 0)
  })
})

test('Digest checks all visible memories and serializes duplicate proposals across turns', async () => {
  await withService(async ({ service, cwdA, cwdB }) => {
    const older = await service.perform(ui, { action: 'remember', text: 'Do not repeat this.', scope: 'global' })
    const actor = { ...agent, via: 'digest', workspace: cwdA }
    // Populate the other workspace first in the most-recent-first list.
    service.find(older.record.id).updatedAt = '2000-01-01'
    for (let i = 0; i < 85; i++) {
      service.state.memories.push({ id: 'other-' + i, workspace: cwdB, status: 'active', scope: 'workspace',
        kind: 'fact', text: 'Other project ' + i, updatedAt: '2025-01-01' })
    }
    const context = await service.digestContext(cwdA)
    assert.deepEqual(context.map(item => item.text), ['Do not repeat this.'])
    assert.deepEqual(await service.perform(actor, { action: 'propose', text: 'Do   NOT repeat this.' }), { duplicate: true })
    const results = await Promise.all([1, 2].map(turn =>
      service.perform({ ...actor, turn }, { action: 'propose', text: 'Other project 1' })))
    assert.equal(results.filter(result => result.duplicate).length, 1)
    assert.equal((await service.view()).counts.candidate, 1)
  })
})

test('Digest evidence keeps its original provenance through review, approval and undo', async () => {
  await withService(async ({ service, cwdA }) => {
    const actor = { ...agent, via: 'digest', workspace: cwdA, session: 'abc12345', turn: 5,
      digest: { turn: 5, transcriptHash: 'a'.repeat(24), provider: 'offline', model: 'script' } }
    const { record } = await service.perform(actor, { action: 'propose', text: 'Review this.', evidence: 'Reason.' })
    const { id, source } = record
    for (const action of ['remember', 'approve', 'reject', 'update', 'forget', 'undo', 'resumeRecall']) {
      await expectCode(service.perform(actor, { action, id, text: 'No escalation', pinned: true }), 'MEMORY_USER_ONLY')
    }
    await expectCode(service.perform(agent, { action: 'forget', id }), 'MEMORY_USER_ONLY')
    assert.equal((await service.perform(agent, { action: 'update', id, pinned: true })).record.pinned, false)
    const edit = await service.perform(ui, { action: 'update', id, evidence: 'Checked.', source: { via: 'studio' } })
    assert.deepEqual(edit.record.source, source)
    assert.equal(edit.record.status, 'candidate')
    assert.equal(service.recall(cwdA, 'Review').count, 0)
    const approved = await service.perform(ui, { action: 'approve', id })
    assert.deepEqual(approved.record.source.digest, source.digest)
    assert.equal(approved.record.pinned, false)
    const undone = await service.perform(ui, { action: 'undo' })
    assert.deepEqual(undone.record.source, source)
    assert.equal(undone.record.status, 'candidate')
  })
})
