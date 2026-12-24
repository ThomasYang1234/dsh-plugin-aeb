/**
 * Bounded, local-only timeline of binding outcomes. It contains no prompts,
 * commands or output, and keeps counters both globally and per experience bank.
 */
import { randomUUID } from 'node:crypto'
import { mkdir, readFile } from 'node:fs/promises'
import { dirname } from 'node:path'
import { writeJsonAtomic } from './store.js'

const EMPTY_COUNTERS = Object.freeze({ decisions: 0, advised: 0, enforced: 0, learned: 0, warnings: 0 })

function bump(counters, item) {
  if (item.kind === 'decision') {
    counters.decisions += 1
    if (item.vetoed === true) counters.enforced += 1
  } else if (item.kind === 'advice') counters.advised += 1
  else if (item.kind === 'learned' && item.committed === true) counters.learned += 1
  else if (item.kind === 'warning') counters.warnings += 1
}

function validCounters(value) {
  const counters = { ...EMPTY_COUNTERS }
  if (!value || typeof value !== 'object') return counters
  for (const key of Object.keys(EMPTY_COUNTERS)) {
    if (Number.isSafeInteger(value[key]) && value[key] >= 0) counters[key] = value[key]
  }
  return counters
}

export class ActivityLog {
  constructor(file, { limit = 80 } = {}) {
    this.file = file
    this.limit = limit
    this.events = []
    this.counters = { ...EMPTY_COUNTERS }
    this.byBank = {}
    this.writeFailed = false
    this.ready = this.load()
    this.writes = this.ready.catch(() => {})
  }

  async load() {
    try {
      const data = JSON.parse(await readFile(this.file, 'utf8'))
      if (Array.isArray(data.events)) this.events = data.events.filter(item => item && typeof item === 'object').slice(-this.limit)
      this.counters = validCounters(data.counters)
      let hasBankCounters = false
      if (data.byBank && typeof data.byBank === 'object') {
        hasBankCounters = true
        for (const [bankId, value] of Object.entries(data.byBank)) {
          if (bankId.length <= 32 && value && typeof value === 'object') this.byBank[bankId] = validCounters(value)
        }
      }
      if (!hasBankCounters) {
        // Best-effort backfill for pre-v2 local timelines (bounded by this.limit).
        for (const item of this.events) {
          if (typeof item.bankId !== 'string' || !item.bankId) continue
          if (!this.byBank[item.bankId]) this.byBank[item.bankId] = { ...EMPTY_COUNTERS }
          bump(this.byBank[item.bankId], item)
        }
      }
    } catch {
      // No timeline yet (or a damaged optional cache): the dashboard starts fresh.
    }
  }

  async persist() {
    await mkdir(dirname(this.file), { recursive: true })
    await writeJsonAtomic(this.file, { version: 2, counters: this.counters, byBank: this.byBank, events: this.events })
  }

  /** Append immediately in memory; persistence is ordered and never blocks a tool call. */
  record(event) {
    const kind = typeof event.kind === 'string' ? event.kind : 'unknown'
    const safe = {}
    for (const [key, value] of Object.entries(event)) {
      if (key === 'id' || key === 'time' || key === 'kind') continue
      if (typeof value === 'string') safe[key] = value.slice(0, 1000)
      else if (typeof value === 'boolean' || (typeof value === 'number' && Number.isFinite(value))) safe[key] = value
    }
    const item = { id: randomUUID(), time: new Date().toISOString(), ...safe, kind }
    this.events.push(item)
    if (this.events.length > this.limit) this.events.splice(0, this.events.length - this.limit)
    bump(this.counters, item)
    if (typeof item.bankId === 'string' && item.bankId) {
      if (!this.byBank[item.bankId]) this.byBank[item.bankId] = { ...EMPTY_COUNTERS }
      bump(this.byBank[item.bankId], item)
    }
    this.writes = this.writes.then(() => this.persist()).then(() => { this.writeFailed = false }, () => { this.writeFailed = true })
    return this.writes
  }

  snapshot() {
    return { events: this.events.map(event => ({ ...event })), counters: { ...this.counters }, writeFailed: this.writeFailed }
  }

  countersFor(bankId) {
    return bankId && this.byBank[bankId] ? { ...this.byBank[bankId] } : { ...EMPTY_COUNTERS }
  }

  async flush() {
    await this.writes
  }
}
