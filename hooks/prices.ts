import type { Usage } from '../types'

/**
 * Claude API prices in dollars per million tokens, in the order of `Usage`:
 * input, output, cache read, 5-minute and 1-hour cache write.
 * Source: https://platform.claude.com/docs/en/about-claude/pricing (December 2026)
 */
const PRICES: Record<string, Usage> = {
  'fable-5-2': [8, 40, 0.2, 10, 16],
  'mythos-5-2': [8, 40, 0.2, 10, 16],
  'fable-5-1': [10, 50, 0.25, 12.5, 20],
  'mythos-5-1': [10, 50, 0.25, 12.5, 20],
  'fable-5': [10, 50, 1, 12.5, 20],
  'mythos-5': [10, 50, 1, 12.5, 20],
  'opus-5-6': [4, 20, 0.2, 5, 8],
  'opus-5-5': [4, 20, 0.2, 5, 8],
  'opus-5': [5, 25, 0.5, 6.25, 10],
  'opus-4-8': [5, 25, 0.5, 6.25, 10],
  'opus-4-7': [5, 25, 0.5, 6.25, 10],
  'opus-4-6': [5, 25, 0.5, 6.25, 10],
  'opus-4-5': [5, 25, 0.5, 6.25, 10],
  'opus-4-1': [15, 75, 1.5, 18.75, 30],
  'opus-4': [15, 75, 1.5, 18.75, 30],
  'sonnet-5-6': [2, 10, 0.1, 2.5, 4],
  'sonnet-5-5': [2, 10, 0.1, 2.5, 4],
  'sonnet-5': [2, 10, 0.2, 2.5, 4],
  'sonnet-4-6': [3, 15, 0.3, 3.75, 6],
  'sonnet-4-5': [3, 15, 0.3, 3.75, 6],
  'sonnet-4': [3, 15, 0.3, 3.75, 6],
  'haiku-5-5': [0.1, 0.5, 0.01, 0.125, 0.2],
  'haiku-5-5|long': [0.5, 2.5, 0.05, 0.625, 1],
  'haiku-4-5': [1, 5, 0.1, 1.25, 2],
}

/** A prompt longer than this many tokens is billed at the model's "|long" prices. */
const LONG_PROMPT: Record<string, number> = { 'haiku-5-5': 100_000 }
const FAST_MULTIPLIER = 2
const US_MULTIPLIER = 1.1
export const DOLLARS_PER_SEARCH = 0.01

const bare = (model: string) =>
  model.replace(/^claude-/, '').replace(/\[.*\]$/, '').replace(/-\d{8}$/, '')

/** The model id with what changes its price: "|long", "|fast", "|us". */
export function priceKey(model: string, usage: Usage, speed: unknown, geo: unknown) {
  const [input, , read, write5m, write1h] = usage
  const limit = LONG_PROMPT[bare(model)]
  let key = model
  if (limit !== undefined && input + read + write5m + write1h > limit) key += '|long'
  if (speed === 'fast') key += '|fast'
  if (geo === 'us') key += '|us'

  return key
}

/** What `usage` costs at API prices, or undefined for a model with no known price. */
export function dollars(key: string, usage: Usage): number | undefined {
  const [model = '', ...variants] = key.split('|')
  const price = PRICES[bare(model) + (variants.includes('long') ? '|long' : '')]
  if (!price) return undefined
  let sum = 0
  usage.forEach((tokens, i) => (sum += (tokens * (price[i] ?? 0)) / 1e6))
  if (variants.includes('fast')) sum *= FAST_MULTIPLIER
  if (variants.includes('us')) sum *= US_MULTIPLIER

  return sum
}

/** "claude-opus-5-5|fast" → "Opus 5.5", "claude-sonnet-4-5-20250929" → "Sonnet 4.5" */
export function modelName(key: string) {
  const parts = bare(key.split('|')[0] ?? '').split('-')
  const family = parts.filter(p => !/^\d+$/.test(p)).map(p => p.charAt(0).toUpperCase() + p.slice(1))
  const version = parts.filter(p => /^\d+$/.test(p)).join('.')

  return [...family, version].filter(Boolean).join(' ')
}
