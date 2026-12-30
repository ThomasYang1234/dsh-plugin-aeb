import assert from 'node:assert/strict'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import test from 'node:test'
import { LearningControls } from '../src/controls.js'

test('Per-bank learning pause persists, is isolated and serializes updates', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'aeb-controls-test-'))
  const file = join(dir, 'studio', 'controls.json')
  const a = 'a'.repeat(12)
  const b = 'b'.repeat(12)
  try {
    const controls = new LearningControls({ file })
    assert.equal(await controls.paused(a), false)
    const results = await Promise.all([controls.setPaused(a, true), controls.setPaused(b, true), controls.setPaused(a, false), controls.setPaused(a, true)])
    assert.deepEqual(results, [{ learningPaused: true }, { learningPaused: true }, { learningPaused: false }, { learningPaused: true }])
    assert.equal(await controls.paused(a), true)
    assert.equal(await controls.paused(b), true)
    assert.deepEqual(await controls.setPaused(a, true), { learningPaused: true })
    const disk = JSON.parse(await readFile(file, 'utf8'))
    assert.deepEqual(disk, { version: 1, learningPaused: { [a]: true, [b]: true }, autoSummarize: {} })

    const reloaded = new LearningControls({ file })
    assert.equal(await reloaded.paused(a), true)
    await reloaded.setPaused(a, false)
    assert.equal(await reloaded.paused(a), false)
    assert.equal(await reloaded.paused(b), true)
    await assert.rejects(controls.setPaused('../bad', true), /invalid bank/)
    await assert.rejects(controls.setPaused(a, 'yes'), /boolean/)
  } finally {
    await rm(dir, { recursive: true, force: true, maxRetries: 5 })
  }
})

test('An invalid bank choice cannot fall back to a paid plugin default', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'aeb-controls-test-'))
  t.after(() => rm(dir, { recursive: true, force: true, maxRetries: 5 }))
  const file = join(dir, 'controls.json')
  const bank = 'abcdef123456'
  const raw = JSON.stringify({ version: 1, learningPaused: {}, autoSummarize: { [bank]: 'false' } })
  await writeFile(file, raw)
  const controls = new LearningControls({ file })
  assert.equal(await controls.autoSummarize(bank, true), false)
  assert.equal(await controls.paused(bank), true)
  await assert.rejects(controls.setAutoSummarize(bank, true), /AEB_CONTROLS_UNREADABLE/)
  assert.equal(await readFile(file, 'utf8'), raw)
})

test('Per-bank auto-summary persists, uses its plugin fallback and serializes with learning controls', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'aeb-controls-test-'))
  const file = join(dir, 'studio', 'controls.json')
  const a = 'a'.repeat(12)
  const b = 'b'.repeat(12)
  try {
    const controls = new LearningControls({ file })
    assert.equal(await controls.autoSummarize(a), false)
    assert.equal(await controls.autoSummarize(a, true), true)
    assert.equal(await controls.paused(a), false)
    const results = await Promise.all([
      controls.setAutoSummarize(a, true), controls.setPaused(b, true), controls.setAutoSummarize(b, false),
      controls.setPaused(a, true), controls.setAutoSummarize(a, true),
    ])
    assert.deepEqual(results, [
      { autoSummarize: true }, { learningPaused: true }, { autoSummarize: false },
      { learningPaused: true }, { autoSummarize: true },
    ])
    assert.equal(await controls.autoSummarize(a, false), true)
    assert.equal(await controls.autoSummarize(b, true), false)
    assert.equal(await controls.paused(a), true)
    assert.equal(await controls.paused(b), true)
    assert.deepEqual(controls.snapshot(a), { learningPaused: true, autoSummarize: true })
    assert.deepEqual(await controls.setAutoSummarize(a, true), { autoSummarize: true })
    assert.deepEqual(JSON.parse(await readFile(file, 'utf8')), {
      version: 1, learningPaused: { [a]: true, [b]: true }, autoSummarize: { [a]: true, [b]: false },
    })

    const reloaded = new LearningControls({ file })
    assert.equal(await reloaded.autoSummarize(a), true)
    assert.equal(await reloaded.autoSummarize(b, true), false)
    await reloaded.setAutoSummarize(a, false)
    assert.equal(await reloaded.autoSummarize(a, true), false)
    await assert.rejects(controls.setAutoSummarize('../bad', true), /invalid bank/)
    await assert.rejects(controls.setAutoSummarize(a, 'yes'), /boolean/)

    const legacyFile = join(dir, 'legacy-controls.json')
    await writeFile(legacyFile, JSON.stringify({ version: 1, learningPaused: { [b]: true } }), 'utf8')
    const legacy = new LearningControls({ file: legacyFile })
    assert.equal(await legacy.paused(b), true)
    assert.equal(await legacy.autoSummarize(b, true), true)
    assert.deepEqual(legacy.snapshot(b), { learningPaused: true, autoSummarize: false })
    await legacy.dispose()
  } finally {
    await rm(dir, { recursive: true, force: true, maxRetries: 5 })
  }
})

test('Unreadable controls fail closed for automatic learning and reject ambiguous writes', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'aeb-controls-test-'))
  const file = join(dir, 'studio', 'controls.json')
  const a = 'a'.repeat(12)
  try {
    await mkdir(dirname(file), { recursive: true })
    await writeFile(file, '{not-json', 'utf8')
    const controls = new LearningControls({ file })
    assert.equal(await controls.paused(a), true)
    assert.equal(await controls.autoSummarize(a, true), false)
    assert.equal(controls.loadError, 'AEB_CONTROLS_UNREADABLE')
    await assert.rejects(controls.setPaused(a, false), /AEB_CONTROLS_UNREADABLE/)
    await assert.rejects(controls.setAutoSummarize(a, true), /AEB_CONTROLS_UNREADABLE/)
  } finally {
    await rm(dir, { recursive: true, force: true, maxRetries: 5 })
  }
})
