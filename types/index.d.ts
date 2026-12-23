/** Billed tokens: input, output, cache reads, 5-minute and 1-hour cache writes. */
export type Usage = [number, number, number, number, number]

/** One local day's activity. */
export type DayStat = {
  /** User and assistant entries in the main transcripts. */
  messages: number
  /** Sessions with a message that day. */
  active: number
  /** Sessions started that day, per local hour ("0" to "23"). */
  starts: Record<string, number>
  /** Web searches Claude ran on the server. */
  searches: number
  /** Per model and price variant ("claude-opus-5-5|fast"), each reply once. */
  usage: Record<string, Usage>
}

export type Stats = {
  /** Keyed by local day, YYYY-MM-DD. */
  days: Record<string, DayStat>
  scanned: number
  total: number
  isScanning: boolean
  updatedAt: number
}

export type StatsTab = 'overview' | 'models'
export type StatsRange = 'all' | '30' | '7'

declare module 'claude-code' {
  interface PluginState {
    'stats-heatmap': {
      stats: Shaped<Stats>
      tab: StatsTab
      range: StatsRange
    }
  }
}
