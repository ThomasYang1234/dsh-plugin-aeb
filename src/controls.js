/** Per-bank user controls stored beside the read-only Studio metadata. */
import { mkdir, readFile } from 'node:fs/promises'
import { dirname } from 'node:path'
import { writeJsonAtomic } from './store.js'

const validBank = id => typeof id === 'string' && /^[a-f0-9]{12}$/.test(id)

export class LearningControls {
  constructor({ file }) {
    this.file = file
    this.state = { version: 1, learningPaused: {}, autoSummarize: {} }
    this.loadError = null
    this.ready = this.load()
    this.queue = this.ready.catch(() => {})
  }

  async load() {
    try {
      const data = JSON.parse(await readFile(this.file, 'utf8'))
      if (!data || typeof data !== 'object' || (data.version !== undefined && data.version !== 1) || typeof data.learningPaused !== 'object'
          || data.learningPaused === null || Array.isArray(data.learningPaused)) throw new Error('invalid controls')
      for (const [bank, paused] of Object.entries(data.learningPaused)) {
        if (!validBank(bank) || typeof paused !== 'boolean') throw new Error('invalid learning control')
        this.state.learningPaused[bank] = paused
      }
      if (data.autoSummarize !== undefined) {
        if (typeof data.autoSummarize !== 'object' || data.autoSummarize === null || Array.isArray(data.autoSummarize)) {
          throw new Error('invalid auto-summary controls')
        }
        for (const [bank, enabled] of Object.entries(data.autoSummarize)) {
          if (!validBank(bank) || typeof enabled !== 'boolean') throw new Error('invalid auto-summary control')
          this.state.autoSummarize[bank] = enabled
        }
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
    return {
      learningPaused: validBank(bankId) && this.state.learningPaused[bankId] === true,
      autoSummarize: validBank(bankId) && this.state.autoSummarize[bankId] === true,
    }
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
      await writeJsonAtomic(this.file, { version: 1, learningPaused: next, autoSummarize: this.state.autoSummarize })
      this.state.learningPaused = next
      return { learningPaused: paused }
    })
    this.queue = run.then(() => undefined, () => undefined)
    return run
  }

  /**
   * Undefined means "no per-bank choice yet, use the plugin default". A corrupt
   * control file fails closed for auto-summary because each run is a paid model call.
   */
  async autoSummarize(bankId, fallback = false) {
    await this.ready
    await this.queue
    if (this.loadError) return false
    if (validBank(bankId) && typeof this.state.autoSummarize[bankId] === 'boolean') {
      return this.state.autoSummarize[bankId]
    }
    return fallback === true
  }

  async setAutoSummarize(bankId, enabled) {
    if (!validBank(bankId)) throw new TypeError('invalid bank id')
    if (typeof enabled !== 'boolean') throw new TypeError('enabled must be a boolean')
    const run = this.queue.then(async () => {
      await this.ready
      if (this.loadError) throw new Error(this.loadError)
      if (this.state.autoSummarize[bankId] === enabled) return { autoSummarize: enabled }
      const next = { ...this.state.autoSummarize, [bankId]: enabled }
      await mkdir(dirname(this.file), { recursive: true })
      await writeJsonAtomic(this.file, { version: 1, learningPaused: this.state.learningPaused, autoSummarize: next })
      this.state.autoSummarize = next
      return { autoSummarize: enabled }
    })
    this.queue = run.then(() => undefined, () => undefined)
    return run
  }

  async dispose() {
    await this.ready
    await this.queue
  }
}
