import type { EngineInterface } from 'claude-code'

import type { DayStat, Usage } from '../types'
import { dayKey } from './dates'
import { priceKey } from './prices'

// Bump the version when FileEntry changes: older caches are then dropped.
const CACHE_PREFIX = 'files-'
const CACHE_KEY = `${CACHE_PREFIX}v3`
const CHUNK = 4 * 1024 * 1024
const ID_LENGTH = 6

type FileDay = { messages: number; searches: number; usage: Record<string, Usage> }

/** A reply as counted so far; its later lines can only raise the numbers. */
type Reply = { id: string; day: string; key: string; usage: Usage; searches: number }

/** What one transcript contributed, cached across sessions. */
type FileEntry = {
  size: number
  mtimeMs: number
  /** Bytes read so far: up to the last complete line. */
  read: number
  isSubagent: boolean
  /** Day and hour of the first message. */
  start?: [string, number]
  days: Record<string, FileDay>
  /** The replies counted here, ID_LENGTH characters each. */
  ids: string
  last?: Reply
}

type Found = { path: string; size: number; mtimeMs: number; isSubagent: boolean }

async function projectsDir($: EngineInterface) {
  const custom = await $.env.get('CLAUDE_CONFIG_DIR')
  const home = (await $.env.get('USERPROFILE')) ?? (await $.env.get('HOME')) ?? '~'

  return `${(custom || `${home}/.claude`).replace(/[\\/]+$/, '')}/projects`
}

async function findTranscripts($: EngineInterface, root: string) {
  const list = (path: string) => $.fs.list(path).catch(() => [])
  const found: Found[] = []
  for (const project of await list(root)) {
    if (project.kind !== 'dir') continue
    const dir = `${root}/${project.name}`
    for (const item of await list(dir)) {
      if (item.kind === 'file' && item.name.endsWith('.jsonl') && !/\.superseded-|\.filling\.jsonl$/.test(item.name)) {
        found.push({ path: `${dir}/${item.name}`, size: item.size, mtimeMs: item.mtimeMs, isSubagent: false })
      } else if (item.kind === 'dir') {
        const agents = `${dir}/${item.name}/subagents`
        for (const agent of await list(agents)) {
          if (agent.kind === 'file' && /^agent-.*\.jsonl$/.test(agent.name))
            found.push({ path: `${agents}/${agent.name}`, size: agent.size, mtimeMs: agent.mtimeMs, isSubagent: true })
        }
      }
    }
  }

  return found
}

const count = (value: unknown) => (typeof value === 'number' && value > 0 ? value : 0)

function usageOf(raw: Record<string, unknown>): Usage {
  const split = (raw.cache_creation ?? {}) as Record<string, unknown>
  const write1h = count(split.ephemeral_1h_input_tokens)
  // Without a split on record, a cache write is a 5-minute one, the default.
  const write5m = Math.max(count(split.ephemeral_5m_input_tokens), count(raw.cache_creation_input_tokens) - write1h)

  return [count(raw.input_tokens), count(raw.output_tokens), count(raw.cache_read_input_tokens), write5m, write1h]
}

/** Adds what `next` holds beyond `reply` to the entry's day. */
function raise(entry: FileEntry, reply: Reply, next: Usage, searches: number) {
  const day = (entry.days[reply.day] ??= { messages: 0, searches: 0, usage: {} })
  const sum = (day.usage[reply.key] ??= [0, 0, 0, 0, 0])
  next.forEach((n, i) => {
    const more = Math.max(0, n - (reply.usage[i] ?? 0))
    sum[i] = (sum[i] ?? 0) + more
    reply.usage[i] = (reply.usage[i] ?? 0) + more
  })
  day.searches += Math.max(0, searches - reply.searches)
  reply.searches = Math.max(searches, reply.searches)
}

function readLine(line: string, entry: FileEntry, open: Map<string, Reply>, counted: Set<string>) {
  if (!line.includes('"type":"user"') && !line.includes('"type":"assistant"')) return
  let row
  try {
    row = JSON.parse(line)
  } catch {
    return
  }
  if (row?.type !== 'user' && row?.type !== 'assistant') return
  if (row.isSidechain && !entry.isSubagent) return
  const when = new Date(row.timestamp)
  if (typeof row.timestamp !== 'string' || Number.isNaN(when.getTime())) return

  const today = dayKey(when)
  if (!entry.isSubagent) {
    entry.start ??= [today, when.getHours()]
    ;(entry.days[today] ??= { messages: 0, searches: 0, usage: {} }).messages++
  }

  const message = row.message
  const usage = message?.usage
  if (row.type !== 'assistant' || !usage || typeof message.model !== 'string' || message.model === '<synthetic>') return

  const addReply = (id: string, model: string, tokens: Usage, speed: unknown, searches: number) => {
    let reply = open.get(id)
    if (!reply) {
      // Counted before: in an earlier read, or in the session this one was forked from.
      if (counted.has(id)) return
      counted.add(id)
      entry.ids += id
      const key = priceKey(model, tokens, speed, usage.inference_geo)
      reply = { id, day: today, key, usage: [0, 0, 0, 0, 0], searches: 0 }
      open.set(id, reply)
    }
    raise(entry, reply, tokens, searches)
    entry.last = reply
  }

  // One reply is written as several lines, one per content block: its id joins them.
  const id = String(message.id ?? row.requestId ?? row.uuid ?? '').slice(-ID_LENGTH).padStart(ID_LENGTH, '_')
  // An advisor consulted within the reply is billed on its own, at its own model's price.
  const steps: Record<string, unknown>[] = Array.isArray(usage.iterations) ? usage.iterations : []
  steps.forEach((step, i) => {
    if (step && step.type !== 'message' && typeof step.model === 'string')
      addReply(`${id.slice(1)}${i % 10}`, step.model, usageOf(step), step.speed, 0)
  })
  // Some lines leave the totals empty and keep the numbers in the reply's own steps.
  const own = usageOf(usage).some(Boolean) ? [usage] : steps.filter(step => step?.type === 'message')
  const total: Usage = [0, 0, 0, 0, 0]
  for (const part of own) usageOf(part).forEach((n, i) => (total[i] = (total[i] ?? 0) + n))
  addReply(id, message.model, total, usage.speed, count(usage.server_tool_use?.web_search_requests))
}

/** Reads a transcript from where the last read stopped. */
async function readTranscript($: EngineInterface, path: string, entry: FileEntry, counted: Set<string>) {
  const open = new Map<string, Reply>()
  if (entry.last) open.set(entry.last.id, entry.last)
  let rest = ''
  for (let offset = entry.read; offset < entry.size; offset += CHUNK) {
    const text = await $.fs.read(path, { offset, length: Math.min(CHUNK, entry.size - offset) })
    const lines = (rest + text).split('\n')
    rest = lines.pop() ?? ''
    for (const line of lines) readLine(line, entry, open, counted)
  }
  // A line still being written is left for the next read.
  entry.read = entry.size - new TextEncoder().encode(rest).length
}

function* idsOf(entry: FileEntry) {
  for (let i = 0; i < entry.ids.length; i += ID_LENGTH) yield entry.ids.slice(i, i + ID_LENGTH)
}

function sumDays(entries: FileEntry[]) {
  const days: Record<string, DayStat> = {}
  const dayOf = (key: string) => (days[key] ??= { messages: 0, active: 0, starts: {}, searches: 0, usage: {} })
  for (const entry of entries) {
    if (entry.start) {
      const [key, hour] = entry.start
      const { starts } = dayOf(key)
      starts[hour] = (starts[hour] ?? 0) + 1
    }
    for (const [key, from] of Object.entries(entry.days)) {
      const day = dayOf(key)
      day.messages += from.messages
      day.searches += from.searches
      if (from.messages > 0) day.active++
      for (const [model, usage] of Object.entries(from.usage)) {
        const sum = (day.usage[model] ??= [0, 0, 0, 0, 0])
        usage.forEach((n, i) => (sum[i] = (sum[i] ?? 0) + n))
      }
    }
  }

  return days
}

/**
 * Totals per day over every transcript. Only what was added since the last
 * scan is read; transcripts Claude Code has cleaned up keep their history.
 */
export async function collect($: EngineInterface, onProgress: (done: number, total: number) => Promise<unknown>) {
  const cache = ((await $.store.get(CACHE_KEY).catch(() => undefined)) ?? {}) as Record<string, FileEntry>
  const found = await findTranscripts($, await projectsDir($))
  const changed = found.filter(f => cache[f.path]?.size !== f.size || cache[f.path]?.mtimeMs !== f.mtimeMs)
  for (const f of changed) if ((cache[f.path]?.read ?? 0) > f.size) delete cache[f.path] // rewritten: start over

  const counted = new Set<string>()
  for (const entry of Object.values(cache)) for (const id of idsOf(entry)) counted.add(id)

  await onProgress(0, changed.length)
  for (const [i, f] of changed.entries()) {
    const old = cache[f.path]
    const entry: FileEntry = old
      ? { ...(JSON.parse(JSON.stringify(old)) as FileEntry), size: f.size, mtimeMs: f.mtimeMs }
      : { size: f.size, mtimeMs: f.mtimeMs, read: 0, isSubagent: f.isSubagent, days: {}, ids: '' }
    try {
      await readTranscript($, f.path, entry, counted)
      cache[f.path] = entry
    } catch {
      // Gone or locked: the next scan tries again, and may count these replies.
      const kept = new Set(old ? idsOf(old) : [])
      for (const id of idsOf(entry)) if (!kept.has(id)) counted.delete(id)
    }
    if (i % 10 === 9) await onProgress(i + 1, changed.length)
  }

  if (changed.length > 0) {
    await $.store.set(CACHE_KEY, cache).catch(() => {})
    for (const key of await $.store.keys().catch(() => []))
      if (key.startsWith(CACHE_PREFIX) && key !== CACHE_KEY) await $.store.delete(key).catch(() => {})
  }

  return sumDays(Object.values(cache))
}
