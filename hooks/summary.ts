import type { DayStat, Stats, StatsRange } from '../types'
import { addDays, dayKey, parseDay } from './dates'
import { DOLLARS_PER_SEARCH, dollars, modelName } from './prices'

export type Amount = { tokens: number; dollars: number }

/** A day's tokens and cost per model, under its display name, and in all. */
export function amounts(day: DayStat) {
  const models: Record<string, Amount> = {}
  const total: Amount = { tokens: 0, dollars: day.searches * DOLLARS_PER_SEARCH }
  for (const [key, usage] of Object.entries(day.usage)) {
    const tokens = usage.reduce((a, b) => a + b, 0)
    const price = dollars(key, usage) ?? 0
    const model = (models[modelName(key)] ??= { tokens: 0, dollars: 0 })
    model.tokens += tokens
    model.dollars += price
    total.tokens += tokens
    total.dollars += price
  }

  return { models, total }
}

/** The first day the range covers, or '' for all of them. */
export const rangeStart = (today: Date, range: StatsRange) =>
  range === 'all' ? '' : dayKey(addDays(today, 1 - Number(range)))

export function summarize(stats: Stats, today: Date, range: StatsRange) {
  const from = rangeStart(today, range)
  const total: Amount = { tokens: 0, dollars: 0 }
  const byModel: Record<string, Amount> = {}
  const starts: Record<string, number> = {}
  let messages = 0
  let activeDays = 0
  for (const [key, day] of Object.entries(stats.days)) {
    if (key < from) continue
    messages += day.messages
    if (day.messages > 0) activeDays++
    for (const [hour, n] of Object.entries(day.starts)) starts[hour] = (starts[hour] ?? 0) + n
    const sum = amounts(day)
    total.tokens += sum.total.tokens
    total.dollars += sum.total.dollars
    for (const [name, amount] of Object.entries(sum.models)) {
      const model = (byModel[name] ??= { tokens: 0, dollars: 0 })
      model.tokens += amount.tokens
      model.dollars += amount.dollars
    }
  }
  const models = Object.entries(byModel)
    .filter(([, amount]) => amount.tokens > 0)
    .sort((a, b) => b[1].tokens - a[1].tokens)
  // The hour most sessions start in; on a tie, the earlier one.
  const peak = Object.entries(starts).sort((a, b) => b[1] - a[1] || Number(a[0]) - Number(b[0]))[0]

  return {
    total,
    messages,
    sessions: Object.values(starts).reduce((a, b) => a + b, 0),
    activeDays,
    peakHour: peak && Number(peak[0]),
    favorite: models[0]?.[0],
    models,
  }
}

/** Days in a row with a message: up to today (or yesterday), and the most ever. */
export function streaks(stats: Stats, today: Date) {
  const isActive = (key: string) => (stats.days[key]?.messages ?? 0) > 0
  let current = 0
  for (let d = isActive(dayKey(today)) ? today : addDays(today, -1); isActive(dayKey(d)); d = addDays(d, -1)) current++
  let longest = 0
  let run = 0
  let previous = ''
  for (const key of Object.keys(stats.days).filter(isActive).sort()) {
    run = previous && dayKey(addDays(parseDay(previous), 1)) === key ? run + 1 : 1
    longest = Math.max(longest, run)
    previous = key
  }

  return { current, longest }
}
