/** Per-bank user controls stored beside the read-only Studio metadata. */
import { mkdir, readFile } from 'node:fs/promises'
import { dirname } from 'node:path'
import { writeJsonAtomic } from './store.js'

const validBank = id => typeof id === 'string' && /^[a-f0-9]{12}$/.test(id)

export class LearningControls {
  constructor({ file }) {
    this.file = file
    this.state = { version: 1, learningPaused: {} }
    this.loadError = null
    this.ready = this.load()
    this.queue = this.ready.catch(() => {})
  }

  async load() {
    try {
      const data = JSON.parse(await readFile(this.file, 'utf8'))
      if (!data || typeof data !== 'object' || typeof data.learningPaused !== 'object'
          || data.learningPaused === null || Array.isArray(data.learningPaused)) throw new Error('invalid controls')
      for (const [bank, paused] of Object.entries(data.learningPaused)) {
        if (validBank(bank) && typeof paused === 'boolean') this.state.learningPaused[bank] = paused
      }
    } catch (error) {
      if (error?.code !== 'ENOENT') this.loadError = 'AEB_CONTROLS_UNREADABLE'
    }
  }

  /** A corrupt controls file keeps auto-learning paused rather than guessing the user's choice. */
  async paused(bankId) {
    await this.ready
    await this.queue
    if (this.loadError) return true
    return validBank(bankId) && this.state.learningPaused[bankId] === true
  }

  snapshot(bankId) {
    return { learningPaused: validBank(bankId) && this.state.learningPaused[bankId] === true }
  }

  async setPaused(bankId, paused) {
    if (!validBank(bankId)) throw new TypeError('invalid bank id')
    if (typeof paused !== 'boolean') throw new TypeError('paused must be a boolean')
    const run = this.queue.then(async () => {
      await this.ready
      if (this.loadError) throw new Error(this.loadError)
      if ((this.state.learningPaused[bankId] === true) === paused) return { learningPaused: paused }
      const next = { ...this.state.learningPaused, [bankId]: paused }
      await mkdir(dirname(this.file), { recursive: true })
      await writeJsonAtomic(this.file, { version: 1, learningPaused: next })
      this.state.learningPaused = next
      return { learningPaused: paused }
    })
    this.queue = run.then(() => undefined, () => undefined)
    return run
  }

  async dispose() {
    await this.ready
    await this.queue
  }
}
