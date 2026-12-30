/** One shared queue for durable reservations and the latest per-bank digest outcome. */
import { mkdir, readFile } from 'node:fs/promises'
import { dirname } from 'node:path'
import { writeJsonAtomic } from './store.js'
import { sanitizeMemoryText } from './memory.js'

export const DIGEST_WINDOW_MS = 24 * 60 * 60 * 1000
const validBank = id => typeof id === 'string' && /^[a-f0-9]{12}$/.test(id)
const validTime = value => Number.isSafeInteger(value) && value >= 0 && value <= 8.64e15
const validKey = value => typeof value === 'string' && /^[a-zA-Z0-9_-]{1,24}:\d{1,16}$/.test(value)
const reasons = new Set([
  'not_completed', 'cancelled', 'model_unavailable', 'insufficient_evidence', 'duplicate', 'budget',
  'unreadable', 'ledger_write', 'turn_read', 'model_error', 'timeout', 'output_limit', 'invalid_response',
  'invalid_candidates', 'empty', 'duplicates', 'memory_full', 'memory_error', 'interrupted',
])

// Keep provider diagnostics, messages, request identifiers and raw session IDs out of receipts.
export function routeLabel(value, size) {
  if (typeof value !== 'string' || !/^[\p{L}\p{N}_.:@/+-]+$/u.test(value)
      || sanitizeMemoryText(value).redacted) return null
  return value.slice(0, size)
}

function receipt(value) {
  if (!value || !validTime(value.at) || !['running', 'completed', 'failed', 'skipped'].includes(value.status)) return null
  const count = n => Number.isSafeInteger(n) && n >= 0 && n <= 3 ? n : 0
  const tokens = n => Number.isSafeInteger(n) && n >= 0 ? n : null
  return {
    at: value.at, status: value.status, reason: reasons.has(value.reason) ? value.reason : null,
    turn: Number.isSafeInteger(value.turn) ? value.turn : null,
    session: typeof value.session === 'string' && /^[a-f0-9]{8}$/.test(value.session) ? value.session : null,
    reserved: value.reserved === true, provider: routeLabel(value.provider, 64), model: routeLabel(value.model, 128),
    proposed: count(value.proposed), saved: count(value.saved),
    inputTokens: tokens(value.inputTokens), outputTokens: tokens(value.outputTokens),
  }
}

export class DigestBudget {
  constructor({ file }) {
    this.file = file
    this.state = { version: 1, banks: {} }
    this.loadError = null
    this.latest = new Map()
    this.unsaved = new Map()
    this.ready = this.load()
    this.queue = this.ready
  }

  async load() {
    try {
      const data = JSON.parse(await readFile(this.file, 'utf8'))
      if (data?.version !== 1 || !data.banks || typeof data.banks !== 'object' || Array.isArray(data.banks)) {
        throw new Error('invalid digest budget')
      }
      for (const [bank, entry] of Object.entries(data.banks)) {
        if (!validBank(bank) || !Array.isArray(entry?.calls) || !entry.calls.every(validTime)
            || !Array.isArray(entry.seen) || !entry.seen.every(validKey)
            || entry.calls.length > entry.seen.length || entry.seen.length > 100) {
          throw new Error('invalid digest bank')
        }
        const last = receipt(entry.last)
        // A pre-dispatch reservation survived a shutdown. Never replay that request.
        if (last?.status === 'running') Object.assign(last, { status: 'failed', reason: 'interrupted' })
        this.state.banks[bank] = { calls: entry.calls, seen: entry.seen, last }
      }
    } catch (error) {
      if (error?.code !== 'ENOENT') this.loadError = 'AEB_DIGEST_UNREADABLE'
    }
  }

  enqueue(work) {
    const run = this.queue.then(work)
    this.queue = run.catch(() => {})
    return run
  }

  async save(bankId, entry) {
    const next = { version: 1, banks: { ...this.state.banks, [bankId]: entry } }
    await mkdir(dirname(this.file), { recursive: true })
    await writeJsonAtomic(this.file, next)
    this.state = next
  }

  begin(bankId) {
    if (!validBank(bankId)) throw new TypeError('invalid bank id')
    const ticket = Symbol()
    this.latest.set(bankId, ticket)
    return ticket
  }

  async claim(bankId, key, { limit = 3, now = Date.now(), ticket, running } = {}) {
    if (!validBank(bankId)) throw new TypeError('invalid bank id')
    if (!validKey(key)) throw new TypeError('invalid digest key')
    if (!Number.isSafeInteger(limit) || limit < 1 || limit > 50 || !validTime(now)) throw new TypeError('invalid budget')
    return this.enqueue(async () => {
      if (this.loadError) return { allowed: false, reason: 'unreadable' }
      const previous = this.state.banks[bankId] ?? { calls: [], seen: [] }
      if (previous.seen.includes(key)) return { allowed: false, reason: 'duplicate' }
      const calls = previous.calls.filter(time => time > now - DIGEST_WINDOW_MS)
      if (calls.length >= limit) return { allowed: false, reason: 'budget', used: calls.length }
      const entry = { ...previous, calls: [...calls, now], seen: [...previous.seen, key].slice(-100) }
      const current = ticket && this.latest.get(bankId) === ticket
      if (current) entry.last = receipt(running)
      try {
        await this.save(bankId, entry)
        if (current) this.unsaved.delete(bankId)
        return { allowed: true, used: entry.calls.length }
      } catch {
        return { allowed: false, reason: 'ledger_write' }
      }
    })
  }

  // Last scheduled turn wins, even if an older stream finishes later.
  finish(bankId, ticket, result) {
    return this.enqueue(async () => {
      if (this.loadError || this.latest.get(bankId) !== ticket) return
      const previous = this.state.banks[bankId] ?? { calls: [], seen: [] }
      const last = receipt(result)
      try {
        await this.save(bankId, { ...previous, last })
        this.unsaved.delete(bankId)
      } catch {
        this.unsaved.set(bankId, last)
      }
    })
  }

  async view(bankId, { now = Date.now(), limit = 3 } = {}) {
    await this.queue
    if (this.loadError || !validBank(bankId)) {
      return { used: null, limit, availableAt: null, last: null, error: 'unreadable' }
    }
    const bank = this.state.banks[bankId]
    const calls = (bank?.calls ?? []).filter(time => time > now - DIGEST_WINDOW_MS).sort((a, b) => a - b)
    return {
      used: calls.length, limit,
      availableAt: calls.length >= limit ? calls[calls.length - limit] + DIGEST_WINDOW_MS : null,
      last: structuredClone(this.unsaved.get(bankId) ?? bank?.last ?? null),
      error: this.unsaved.has(bankId) ? 'ledger_write' : null,
    }
  }

  async usage(bankId, options) {
    return (await this.view(bankId, options)).used ?? 0
  }

  async dispose() {
    await this.queue
  }
}
