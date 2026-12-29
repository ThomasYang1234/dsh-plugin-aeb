/** Read-only views over AEB's on-disk experience snapshots. Never mutates a store. */
import { createHash, randomUUID } from 'node:crypto'
import { mkdir, readFile, readdir, rename, stat, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { basename, join, resolve } from 'node:path'

const MAX_CONDITION_DEPTH = 8
const MAX_CONDITIONS = 64

/** Paths owned by the Studio extension; real workspaces remain under aeb/<cwd-hash>. */
export function studioPaths(home = process.env.DSH_HOME || join(homedir(), '.dsh')) {
  const absolute = resolve(home)
  const root = join(absolute, 'aeb')
  const meta = join(root, '.studio')
  return {
    home: absolute,
    root,
    meta,
    memory: join(absolute, 'aeb-memory', 'memory.json'),
    registry: join(meta, 'workspaces.json'),
    activity: join(meta, 'activity.json'),
    controls: join(meta, 'controls.json'),
    digest: join(absolute, 'aeb-memory', 'digest.json'),
    demo: join(absolute, 'aeb-demo', 'synthetic-demo'),
  }
}

/** Stable, opaque URL id for a memory directory. */
export function bankIdFor(memory) {
  return createHash('sha256').update(resolve(memory)).digest('hex').slice(0, 12)
}

async function readJson(file) {
  const raw = await readFile(file, 'utf8')
  return JSON.parse(raw.charCodeAt(0) === 0xfeff ? raw.slice(1) : raw)
}

/** Write beside the destination and rename, so readers never see a half document. */
export async function writeJsonAtomic(file, value) {
  const temporary = file + '.' + process.pid + '.' + randomUUID() + '.tmp'
  await writeFile(temporary, JSON.stringify(value), 'utf8')
  await rename(temporary, file)
}

async function exists(file) {
  try {
    await stat(file)
    return true
  } catch (error) {
    if (error?.code === 'ENOENT' || error?.code === 'ENOTDIR') return false
    throw error
  }
}

let registryWrites = Promise.resolve()

/**
 * Remember which working directory owns a per-cwd memory. This is display
 * metadata only: AEB's snapshot remains the sole authority for experiences.
 */
export function rememberWorkspace(paths, { memory, cwd }) {
  const absoluteMemory = resolve(memory)
  const write = async () => {
    await mkdir(paths.meta, { recursive: true })
    let registry = { version: 1, workspaces: {} }
    try {
      const previous = await readJson(paths.registry)
      if (previous && typeof previous === 'object' && previous.workspaces && typeof previous.workspaces === 'object') {
        registry = { version: 1, workspaces: { ...previous.workspaces } }
      }
    } catch (error) {
      if (error?.code !== 'ENOENT' && error?.name !== 'SyntaxError') throw error
    }
    if (typeof cwd !== 'string' || !cwd.trim()) return
    registry.workspaces[absoluteMemory] = { cwd, lastSeenAt: new Date().toISOString() }
    await writeJsonAtomic(paths.registry, registry)
  }
  const next = registryWrites.then(write, write)
  registryWrites = next.catch(() => {})
  return next
}

function compactCondition(node, depth = 0, budget = { count: 0 }) {
  if (!node || typeof node !== 'object' || depth > MAX_CONDITION_DEPTH || budget.count >= MAX_CONDITIONS) return null
  for (const key of ['ALL', 'ANY', 'NOT']) {
    const raw = node[key]
    if (!raw) continue
    const list = Array.isArray(raw) ? raw : [raw]
    const children = []
    for (const child of list) {
      const value = compactCondition(child, depth + 1, budget)
      if (value) children.push(value)
    }
    if (children.length) return { op: key, children }
  }
  if (typeof node.feature_key !== 'string') return null
  budget.count += 1
  return {
    op: 'PREDICATE',
    feature: node.feature_key,
    operator: typeof node.operator === 'string' ? node.operator : 'UNKNOWN',
    value: node.expected_value ?? null,
    temporal: typeof node.temporal_scope?.kind === 'string' ? node.temporal_scope.kind : null,
  }
}

function numeric(value, fallback = 0) {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback
}

function summarizeExperience(record) {
  const statement = typeof record.experience_statement === 'string' && record.experience_statement.trim()
    ? record.experience_statement
    : typeof record.reusable_guidance === 'string' ? record.reusable_guidance : ''
  const taskIds = Array.isArray(record.source_task_ids) ? record.source_task_ids.filter(id => typeof id === 'string') : []
  const escalation = record.escalation_conditions && typeof record.escalation_conditions === 'object'
    ? record.escalation_conditions : {}
  const preferred = typeof record.preferred_initial_action === 'string' ? record.preferred_initial_action : null
  return {
    id: typeof record.experience_id === 'string' ? record.experience_id : '',
    version: Number.isSafeInteger(record.experience_version) ? record.experience_version : 0,
    statement,
    guidance: typeof record.reusable_guidance === 'string' ? record.reusable_guidance : statement,
    advice: typeof record.advice_template === 'string' ? record.advice_template : null,
    lifecycle: typeof record.lifecycle_status === 'string' ? record.lifecycle_status : 'unknown',
    supportCount: numeric(record.support_count),
    independentTaskCount: new Set(taskIds).size,
    evidenceCount: Array.isArray(record.evidence_record_ids) ? record.evidence_record_ids.length : 0,
    confidence: typeof record.confidence === 'number' && Number.isFinite(record.confidence) ? record.confidence : null,
    preferredAction: preferred,
    supportedActions: Array.isArray(record.supported_binding_actions)
      ? record.supported_binding_actions.filter(action => typeof action === 'string') : [],
    createdAt: typeof record.created_at === 'string' ? record.created_at : null,
    updatedAt: typeof record.updated_at === 'string' ? record.updated_at : null,
    latestUpdateTaskId: typeof record.latest_update_task_id === 'string' ? record.latest_update_task_id : null,
    originatingSnapshotId: typeof record.originating_snapshot_id === 'string' ? record.originating_snapshot_id : null,
    rationale: typeof record.rationale === 'string' ? record.rationale : null,
    benchmarkScope: Array.isArray(record.benchmark_scope)
      ? record.benchmark_scope.filter(item => typeof item === 'string') : [],
    escalation: {
      support: Number.isSafeInteger(escalation.minimum_support_count_for_enforcement)
        ? escalation.minimum_support_count_for_enforcement : null,
      tasks: Number.isSafeInteger(escalation.minimum_independent_tasks_for_enforcement)
        ? escalation.minimum_independent_tasks_for_enforcement : null,
      explicitViolation: escalation.requires_explicit_violation === true,
    },
    conditions: {
      trigger: compactCondition(record.trigger_conditions),
      violation: compactCondition(record.violation_conditions),
      release: compactCondition(record.release_conditions),
      satisfaction: compactCondition(record.satisfaction_conditions),
      downgrade: compactCondition(record.downgrade_conditions),
    },
  }
}

const lifecycleOrder = { active: 0, candidate: 1, weakened: 2, retired: 3 }

/** Read one committed snapshot into the small, UI-facing projection. */
export async function readBank(memory) {
  const metadata = await readJson(join(memory, 'store_metadata.json'))
  const snapshotId = typeof metadata.current_snapshot_id === 'string' ? metadata.current_snapshot_id : ''
  if (!/^M_\d{6}$/.test(snapshotId)) throw new Error('AEB store has no valid current snapshot')
  const folder = join(memory, 'snapshots', snapshotId)
  const [manifest, refs] = await Promise.all([
    readJson(join(folder, 'manifest.json')),
    readJson(join(folder, 'record_refs.json')),
  ])
  const versions = refs.experiences && typeof refs.experiences === 'object' ? refs.experiences : {}
  const experiences = []
  let support = 0
  let evidence = 0
  let confidenceWeighted = 0
  let confidenceWeight = 0
  const independentTasks = new Set()
  for (const [experienceId, version] of Object.entries(versions)) {
    if (!/^[a-zA-Z0-9_-]+$/.test(experienceId) || !Number.isSafeInteger(version) || version < 0) continue
    let record
    try {
      record = await readJson(join(memory, 'records', 'experiences', experienceId,
        'v' + String(version).padStart(6, '0') + '.json'))
    } catch {
      continue
    }
    const item = summarizeExperience(record)
    if (!item.id) item.id = experienceId
    experiences.push(item)
    support += item.supportCount
    evidence += item.evidenceCount
    if (item.confidence !== null) {
      confidenceWeighted += item.confidence * Math.max(1, item.supportCount)
      confidenceWeight += Math.max(1, item.supportCount)
    }
    if (Array.isArray(record.source_task_ids)) {
      for (const taskId of record.source_task_ids) if (typeof taskId === 'string') independentTasks.add(taskId)
    }
  }
  experiences.sort((left, right) => (lifecycleOrder[left.lifecycle] ?? 9) - (lifecycleOrder[right.lifecycle] ?? 9)
    || right.supportCount - left.supportCount || right.version - left.version)
  const rawCounts = manifest.record_count_by_lifecycle && typeof manifest.record_count_by_lifecycle === 'object'
    ? manifest.record_count_by_lifecycle : {}
  const counts = {
    active: numeric(rawCounts.active), candidate: numeric(rawCounts.candidate),
    retired: numeric(rawCounts.retired), weakened: numeric(rawCounts.weakened),
  }
  return {
    snapshotId,
    snapshotSequence: Number.isSafeInteger(manifest.snapshot_sequence) ? manifest.snapshot_sequence : null,
    updatedAt: typeof metadata.updated_at === 'string' ? metadata.updated_at : null,
    createdAt: typeof metadata.created_at === 'string' ? metadata.created_at : null,
    benchmark: typeof metadata.benchmark === 'string' ? metadata.benchmark : null,
    campaign: typeof metadata.campaign_id === 'string' ? metadata.campaign_id : null,
    counts,
    totalExperiences: experiences.length,
    stats: {
      support,
      independentTasks: independentTasks.size,
      evidence,
      confidence: confidenceWeight > 0 ? confidenceWeighted / confidenceWeight : null,
    },
    experiences,
  }
}

async function readRegistry(paths) {
  try {
    const registry = await readJson(paths.registry)
    return registry && typeof registry.workspaces === 'object' ? registry.workspaces : {}
  } catch {
    return {}
  }
}

/**
 * Find every readable bank for this profile, labelling per-cwd stores using
 * the Studio metadata when present. An unreadable bank stays visible as an
 * explicit error instead of hiding or breaking the other banks.
 */
export async function listBanks({ paths, configuredMemory }) {
  const registry = await readRegistry(paths)
  const candidates = new Map()
  const add = (memory, kind, extra = {}) => {
    if (typeof memory !== 'string' || !memory.trim()) return
    const absolute = resolve(memory)
    if (!candidates.has(absolute)) candidates.set(absolute, { memory: absolute, kind, ...extra })
    else {
      const found = candidates.get(absolute)
      if (typeof extra.cwd === 'string' && !found.cwd) found.cwd = extra.cwd
      if (typeof extra.lastSeenAt === 'string') found.lastSeenAt = extra.lastSeenAt
    }
  }
  if (configuredMemory) add(configuredMemory, 'configured')
  for (const [memory, entry] of Object.entries(registry)) {
    if (entry && typeof entry.cwd === 'string') add(memory, 'workspace', { cwd: entry.cwd, lastSeenAt: entry.lastSeenAt })
  }
  try {
    const entries = await readdir(paths.root, { withFileTypes: true })
    for (const entry of entries) {
      if (entry.isDirectory() && !entry.name.startsWith('.')) add(join(paths.root, entry.name), 'workspace')
    }
  } catch (error) {
    if (error?.code !== 'ENOENT') throw error
  }
  add(paths.demo, 'demo')

  const banks = []
  for (const candidate of candidates.values()) {
    if (!await exists(join(candidate.memory, 'store_metadata.json'))) continue
    const id = bankIdFor(candidate.memory)
    const info = registry[candidate.memory]
    const location = candidate.cwd ?? info?.cwd ?? (candidate.kind === 'configured' ? undefined : candidate.memory)
    const label = candidate.kind === 'demo' ? 'synthetic-demo'
      : typeof candidate.cwd === 'string' && candidate.cwd ? basename(candidate.cwd) || candidate.cwd
        : typeof info?.cwd === 'string' && info.cwd ? basename(info.cwd) || info.cwd : basename(candidate.memory)
    const base = {
      id, kind: candidate.kind, label, path: candidate.memory,
      location: location ?? candidate.memory, lastSeenAt: candidate.lastSeenAt ?? info?.lastSeenAt ?? null,
    }
    try {
      banks.push({ ...base, ...await readBank(candidate.memory), error: null })
    } catch (error) {
      banks.push({ ...base, error: typeof error?.message === 'string' ? error.message.slice(0, 200) : 'Unreadable store' })
    }
  }
  const byTime = (a, b) => {
    const one = Date.parse(a.updatedAt ?? a.lastSeenAt ?? '') || 0
    const two = Date.parse(b.updatedAt ?? b.lastSeenAt ?? '') || 0
    return two - one
  }
  banks.sort((a, b) => (a.kind === 'demo' ? 1 : 0) - (b.kind === 'demo' ? 1 : 0) || byTime(a, b))
  const real = banks.filter(bank => bank.kind !== 'demo')
  const preferred = real.find(bank => bank.kind === 'configured')
    ?? real.filter(bank => bank.kind === 'workspace').sort(byTime)[0]
    ?? banks.find(bank => bank.kind === 'demo') ?? banks[0]
  return { banks, defaultBankId: preferred?.id ?? null }
}
