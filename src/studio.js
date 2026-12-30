/** Local, authenticated JSON API and read-only projection for the AEB Studio page. */
import { spawn } from 'node:child_process'
import { createHash, randomUUID } from 'node:crypto'
import { mkdir, readFile, rename, rm, stat } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { ActivityLog } from './activity.js'
import { DigestBudget } from './digest-budget.js'
import { LearningControls } from './controls.js'
import { MemoryError, MemoryService } from './memory.js'
import { bankIdFor, listBanks, rememberWorkspace, studioPaths } from './store.js'

export const API_PREFIX = '/aeb-api'
const SERVER = fileURLToPath(new URL('../bridge/server.py', import.meta.url))
const EVENT_KEYS = new Set([
  'kind', 'bankId', 'turn', 'step', 'session', 'snapshot', 'tool', 'effective', 'reason', 'vetoed',
  'snapshotBefore', 'snapshotAfter', 'acceptedMutations', 'committed', 'providerFailures', 'message', 'code',
])
const STRING_LIMITS = {
  kind: 32, bankId: 20, session: 20, snapshot: 12, tool: 32, effective: 32, reason: 160,
  snapshotBefore: 12, snapshotAfter: 12, message: 240, code: 40,
}

/** Stable short alias for one session; the UI never needs or stores a full session id. */
export function sessionAlias(session) {
  const raw = typeof session?.id === 'string' ? session.id
    : typeof session?.header?.id === 'string' ? session.header.id : ''
  return raw ? createHash('sha256').update(raw).digest('hex').slice(0, 8) : 'local'
}

function scalar(value) {
  return typeof value === 'string' || typeof value === 'boolean'
    || (typeof value === 'number' && Number.isFinite(value))
}

function cleanEvent(event) {
  const clean = {}
  for (const [key, value] of Object.entries(event)) {
    if (!EVENT_KEYS.has(key) || !scalar(value)) continue
    clean[key] = typeof value === 'string' ? value.slice(0, STRING_LIMITS[key] ?? 40) : value
  }
  return clean
}

function headerOf(bank) {
  if (!bank) return null
  const { experiences, ...header } = bank
  return header
}

async function isFile(file) {
  try { return (await stat(file)).isFile() } catch { return false }
}

function runDemoStore(python, root, timeoutMs = 30_000) {
  return new Promise((resolvePromise, reject) => {
    const env = { ...process.env, PYTHONIOENCODING: 'utf-8' }
    delete env.DEEPSEEK_API_KEY
    let child
    try {
      child = spawn(python, ['-IB', SERVER, 'demo-store', root], {
        env, windowsHide: true, shell: false, stdio: ['ignore', 'pipe', 'pipe'],
      })
    } catch (error) {
      reject(error)
      return
    }
    let errorText = ''
    const timer = setTimeout(() => {
      child.kill()
      reject(new Error('demo generation timed out'))
    }, timeoutMs)
    child.on('error', error => { clearTimeout(timer); reject(error) })
    child.stderr?.on('data', chunk => { if (errorText.length < 2048) errorText += String(chunk) })
    child.on('close', code => {
      clearTimeout(timer)
      if (code === 0) resolvePromise()
      else reject(new Error('demo generation failed' + (errorText.trim() ? ': ' + errorText.trim().slice(0, 300) : '')))
    })
  })
}

/**
 * @param {object} options
 * @param {object} options.config validated adapter settings
 * @param {Map<any, object>} options.live live per-session adapter state
 * @param {{warn: Function, info?: Function}} [options.logger]
 * @param {ReturnType<typeof studioPaths>} [options.paths]
 * @param {string} [options.version]
 */
export function createStudio({ config, live, logger, paths = studioPaths(), version }) {
  const log = new ActivityLog(paths.activity)
  const memory = new MemoryService({ file: paths.memory })
  const controls = new LearningControls({ file: paths.controls })
  const digestBudget = new DigestBudget({ file: paths.digest })
  const pendingWorkspace = new Set()
  let demoTask

  function record(event) {
    return log.record(cleanEvent(event))
  }

  async function ensureDemo() {
    if (await isFile(join(paths.demo, 'store_metadata.json'))) {
      return { created: false, bankId: bankIdFor(paths.demo), snapshotId: 'M_000006' }
    }
    if (!demoTask) {
      demoTask = (async () => {
        await mkdir(dirname(paths.demo), { recursive: true })
        const staging = paths.demo + '.staging-' + process.pid + '-' + randomUUID().slice(0, 8)
        try {
          await runDemoStore(config.python, staging)
          try {
            await rename(staging, paths.demo)
          } catch (error) {
            // Another request or process may have published the fixture first.
            if (!await isFile(join(paths.demo, 'store_metadata.json'))) throw error
          }
        } finally {
          await rm(staging, { recursive: true, force: true, maxRetries: 3 }).catch(() => {})
        }
        const metadata = JSON.parse(await readFile(join(paths.demo, 'store_metadata.json'), 'utf8'))
        return { created: true, bankId: bankIdFor(paths.demo), snapshotId: metadata.current_snapshot_id }
      })()
    }
    try {
      return await demoTask
    } finally {
      demoTask = undefined
    }
  }

  async function overview(requestedBank) {
    await log.ready
    await memory.ready
    await controls.ready
    const listing = await listBanks({ paths, configuredMemory: config.memory ? resolve(config.memory) : undefined })
    const selected = listing.banks.find(bank => bank.id === requestedBank)
      ?? listing.banks.find(bank => bank.id === listing.defaultBankId) ?? null
    const activity = log.snapshot()
    const learningPaused = selected ? await controls.paused(selected.id) : false
    const autoSummarize = selected ? await controls.autoSummarize(selected.id, config.autoSummarize) : false
    const memoryView = await memory.view()
    const memoryWorkspace = memoryView.workspace?.path ?? null
    const memoryBankId = memoryWorkspace
      ? config.memory
        ? bankIdFor(resolve(config.memory))
        : bankIdFor(join(paths.root, createHash('sha256').update(memoryWorkspace).digest('hex').slice(0, 24)))
      : null
    const memoryAutoSummarize = memoryBankId ? await controls.autoSummarize(memoryBankId, config.autoSummarize) : false
    const active = []
    for (const state of live.values()) {
      if (state.stopped) continue
      active.push({
        session: state.sessionAlias ?? 'local', bankId: state.bankId ?? null,
        turn: state.turn, step: state.step ?? null, hasAdvice: Boolean(state.advice),
        delivered: Boolean(state.delivered), checked: Boolean(state.checked),
      })
    }
    return {
      version: version ?? '0.7.0',
      now: new Date().toISOString(),
      config: {
        learning: config.learning, model: config.model ?? null, snapshot: config.snapshot ?? null,
        trace: config.trace, maxCalls: config.maxCalls, python: config.python, memory: config.memory ?? null,
        autoSummarize, autoSummarizeMaxCalls: config.autoSummarizeMaxCalls,
        autoSummarizeMaxChars: config.autoSummarizeMaxChars, autoSummarizeMaxTokens: config.autoSummarizeMaxTokens,
      },
      banks: listing.banks.map(headerOf), defaultBankId: listing.defaultBankId, selected, live: active,
      controls: { learningPaused, autoSummarize, error: controls.loadError },
      memoryBankId, memoryAutoSummarize,
      memoryDigest: await digestBudget.view(memoryBankId, { limit: config.autoSummarizeMaxCalls }),
      activity: activity.events.slice().reverse(), counters: log.countersFor(selected?.id), writeFailed: activity.writeFailed,
      memory: memoryView,
    }
  }

  async function readJsonBody(req, limit = 32_768) {
    const chunks = []
    let size = 0
    for await (const chunk of req) {
      size += chunk.length
      if (size > limit) throw new MemoryError('MEMORY_REQUEST_TOO_LARGE', 'Memory request is too large')
      chunks.push(chunk)
    }
    if (size === 0) return {}
    try { return JSON.parse(Buffer.concat(chunks).toString('utf8')) }
    catch { throw new MemoryError('MEMORY_INVALID_INPUT', 'Memory request is not valid JSON') }
  }

  function send(res, status, body) {
    const data = Buffer.from(JSON.stringify(body), 'utf8')
    res.writeHead(status, {
      'Content-Type': 'application/json; charset=utf-8',
      'Content-Length': data.length,
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    })
    res.end(data)
  }

  /** Node handler for the prefixed, peer-authenticated Studio route. */
  async function handle(req, res) {
    let url
    try { url = new URL(req.url ?? '/', 'http://aeb.local') } catch { send(res, 400, { error: 'bad_request' }); return }
    const suffix = url.pathname.startsWith(API_PREFIX) ? url.pathname.slice(API_PREFIX.length) : ''
    try {
      if (suffix === '/overview' && req.method === 'GET') {
        const bank = url.searchParams.get('bank')
        send(res, 200, await overview(bank && /^[a-f0-9]{12}$/.test(bank) ? bank : undefined))
        return
      }
      if (suffix === '/demo' && req.method === 'POST') {
        req.resume()
        send(res, 200, await ensureDemo())
        return
      }
      if (suffix === '/memory/export' && req.method === 'GET') {
        send(res, 200, await memory.exportData())
        return
      }
      if (suffix === '/memory' && req.method === 'POST') {
        const input = await readJsonBody(req)
        if (!input || typeof input !== 'object' || Array.isArray(input)) {
          throw new MemoryError('MEMORY_INVALID_INPUT', 'Memory request must be an object')
        }
        const result = await memory.perform({ surface: 'ui', workspace: input.workspace }, input)
        send(res, 200, { ok: true, ...result, memory: await memory.view() })
        return
      }
      if (suffix === '/control' && req.method === 'POST') {
        const input = await readJsonBody(req)
        const hasLearning = input && typeof input === 'object' && Object.hasOwn(input, 'learningPaused')
        const hasSummary = input && typeof input === 'object' && Object.hasOwn(input, 'autoSummarize')
        if (!input || typeof input !== 'object' || Array.isArray(input)
            || typeof input.bankId !== 'string' || !/^[a-f0-9]{12}$/.test(input.bankId)
            || (!hasLearning && !hasSummary)
            || (hasLearning && typeof input.learningPaused !== 'boolean')
            || (hasSummary && typeof input.autoSummarize !== 'boolean')) {
          throw new MemoryError('MEMORY_INVALID_INPUT', 'A control request needs bankId and a boolean control')
        }
        const result = {}
        if (hasLearning) Object.assign(result, await controls.setPaused(input.bankId, input.learningPaused))
        if (hasSummary) Object.assign(result, await controls.setAutoSummarize(input.bankId, input.autoSummarize))
        send(res, 200, { ok: true, bankId: input.bankId, ...result })
        return
      }
      if (suffix === '/health' && req.method === 'GET') {
        send(res, 200, { ok: true, version: version ?? '0.7.0' })
        return
      }
      if (suffix === '/overview' || suffix === '/demo' || suffix === '/health' || suffix === '/memory' || suffix === '/memory/export' || suffix === '/control') {
        send(res, 405, { error: 'method_not_allowed' })
        return
      }
      send(res, 404, { error: 'not_found' })
    } catch (error) {
      if (error instanceof MemoryError) {
        send(res, 400, { ok: false, error: error.code })
        return
      }
      logger?.warn?.('[AEB Studio] ' + (error?.message ?? 'request failed'))
      send(res, 500, { error: 'studio_failed' })
    }
  }

  return {
    paths,
    log,
    memory,
    digestBudget,
    controls,
    version: version ?? '0.7.0',
    bankId: bankIdFor,
    trackWorkspace(memoryPath, cwd) {
      memory.setCurrentWorkspace(cwd)
      const task = Promise.all([rememberWorkspace(paths, { memory: memoryPath, cwd }), memory.noteWorkspace(cwd)])
        .then(() => undefined)
      pendingWorkspace.add(task)
      task.then(() => pendingWorkspace.delete(task), () => pendingWorkspace.delete(task))
      return task
    },
    record,
    snapshot() { return log.snapshot() },
    overview,
    isLearningPaused: bankId => controls.paused(bankId),
    isAutoSummarizeEnabled: (bankId, fallback = false) => controls.autoSummarize(bankId, fallback),
    ensureDemo,
    handle,
    async dispose() {
      await Promise.allSettled([...pendingWorkspace])
      await memory.queue
      await digestBudget.dispose()
      await controls.dispose()
      await log.flush()
    },
  }
}
