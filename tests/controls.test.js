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
    assert.deepEqual(disk, { version: 1, learningPaused: { [a]: true, [b]: true } })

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

test('Unreadable controls fail closed for automatic learning and reject ambiguous writes', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'aeb-controls-test-'))
  const file = join(dir, 'studio', 'controls.json')
  const a = 'a'.repeat(12)
  try {
    await mkdir(dirname(file), { recursive: true })
    await writeFile(file, '{not-json', 'utf8')
    const controls = new LearningControls({ file })
    assert.equal(await controls.paused(a), true)
    assert.equal(controls.loadError, 'AEB_CONTROLS_UNREADABLE')
    await assert.rejects(controls.setPaused(a, false), /AEB_CONTROLS_UNREADABLE/)
  } finally {
    await rm(dir, { recursive: true, force: true, maxRetries: 5 })
  }
})
