import type { Stats } from '../types'
import { addDays, dayKey, gridStart, parseDay } from './dates'
import { compact, cost, group } from './strings'
import type { Strings } from './strings'
import { amounts } from './summary'
import type { Amount } from './summary'

/** A drawing and the height to show it at: without one, the desktop app gives it 150 pixels. */
export type Drawing = { source: string; height: number }

/**
 * The pixels to draw a pane of so many columns at. A column is a character of
 * the code font, a little under 8 pixels: a drawing slightly too wide is scaled
 * down to fill the pane, while one too narrow would leave its sides empty.
 */
export const drawingWidth = (columns: number) => Math.max(320, Math.min(1600, columns * 8))

/** An SVG source over 131,072 characters is refused. */
const MAX_BARS = 120

/** From the biggest model down; the last shade is for the rest. */
export const MODEL_COLORS = ['#4160cb', '#6a8be0', '#94aeee', '#b9cbf6', '#d6dff8', '#898781'] as const
const MUTED = '#898781'
const EMPTY = 'fill="#808080" fill-opacity=".2"'

const escape = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

/** Shades and tooltips; a tooltip shows while the pointer is on its group. */
const STYLE = `<style>
text{font:12px "DM Sans",system-ui,"Segoe UI",sans-serif}
.h>rect:first-child{fill:transparent}
.t{display:none;pointer-events:none}
.h:hover .t{display:block}
.t rect{fill:#f0efec;stroke:#0b0b0b;stroke-opacity:.15}
.t text{fill:#151515}
.t .b{font-weight:600}
.t .m{fill:#6b6964}
</style>`

const svg = (width: number, height: number, body: string): Drawing => ({
  source: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}">${STYLE}${body}</svg>`,
  height,
})

type TipLine = { text: string; kind?: 'b' | 'm' }

/** The area that shows a tooltip, and the tooltip above it, below it, or at the top, where there is room. */
function hotspot(x: number, y: number, w: number, h: number, frame: { width: number; height: number }, lines: TipLine[]) {
  const width = Math.min(frame.width, Math.max(...lines.map(l => l.text.length * (l.kind === 'b' ? 7 : 6.4))) + 18)
  const tall = lines.length * 16 + 10
  const left = Math.round(Math.min(frame.width - width - 1, Math.max(1, x + w / 2 - width / 2)))
  const above = y - tall - 5
  const below = y + h + 5
  const top = Math.round(above >= 1 ? above : below + tall < frame.height ? below : 1)
  const text = lines
    .map((l, i) => `<tspan x="${left + 9}" y="${top + 17 + i * 16}"${l.kind ? ` class="${l.kind}"` : ''}>${escape(l.text)}</tspan>`)
    .join('')

  return `<g class="h"><rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${w.toFixed(1)}" height="${h.toFixed(1)}"/><g class="t"><rect x="${left}" y="${top}" width="${Math.round(width)}" height="${tall}" rx="6"/><text>${text}</text></g></g>`
}

function longDate(t: Strings, d: Date) {
  return t.date(t.weekdays[d.getDay()] ?? '', d.getDate(), t.months[d.getMonth()] ?? '', d.getFullYear())
}

/** Light to deep blue by `share`, 0 to 1. */
function shade(share: number) {
  const light = [0x92, 0xa8, 0xe6]
  const deep = [0x41, 0x60, 0xcb]

  return `#${light.map((c, i) => Math.round(c + ((deep[i] ?? c) - c) * share).toString(16).padStart(2, '0')).join('')}`
}

/** One square per day over 26 weeks; days before `from` are faded. */
export function heatmap(t: Strings, stats: Stats, today: Date, from: string, width: number) {
  const weeks = 26
  const gap = 3
  const step = (width + gap) / weeks
  const size = step - gap
  const height = Math.ceil(7 * step - gap)
  const start = gridStart(today, weeks)
  const cells: { x: number; y: number; date: Date; key: string; total: Amount }[] = []
  for (let i = 0; i < weeks * 7; i++) {
    const date = addDays(start, i)
    if (date > today) break
    const key = dayKey(date)
    const day = stats.days[key]
    const total = day ? amounts(day).total : { tokens: 0, dollars: 0 }
    cells.push({ x: Math.floor(i / 7) * step, y: (i % 7) * step, date, key, total })
  }
  const most = Math.max(1, ...cells.map(c => c.total.tokens))
  const squares = cells.map(({ x, y, key, total }) => {
    const isActive = total.tokens > 0 || (stats.days[key]?.messages ?? 0) > 0
    const fill = isActive ? `fill="${shade(total.tokens / most)}"` : EMPTY
    return `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${size.toFixed(1)}" height="${size.toFixed(1)}" rx="${(size / 6).toFixed(1)}" ${fill}${key < from ? ' opacity=".3"' : ''}/>`
  })
  // The tooltips come after every square, so that none is drawn over one.
  const tips = cells.map(({ x, y, date, key, total }) => {
    const day = stats.days[key]
    const lines: TipLine[] = [{ text: longDate(t, date), kind: 'm' }]
    if (total.tokens > 0)
      lines.push({ text: `${t.tokens(compact(t, total.tokens))} ${cost(t, total.dollars)}`, kind: 'b' })
    if (day && day.messages > 0)
      lines.push({
        text: `${t.messageCount(group(t, day.messages), day.messages === 1)} · ${t.sessionCount(group(t, day.active), day.active === 1)}`,
        kind: 'm',
      })
    if (lines.length === 1) lines.push({ text: t.noActivity, kind: 'b' })
    return hotspot(x, y, size, size, { width, height }, lines)
  })

  return svg(width, height, squares.join('') + tips.join(''))
}

/** A round step that puts about five of them under `most`. */
function scaleStep(most: number) {
  const magnitude = 10 ** Math.floor(Math.log10(most / 5))
  return magnitude * ([1, 2, 3, 5, 10].find(n => n * magnitude >= most / 5) ?? 10)
}

type Bar = { date: Date; parts: Amount[]; total: Amount }

/** One stacked bar per active day, or per week once there are too many days. */
export function modelChart(
  t: Strings,
  stats: Stats,
  from: string,
  series: { name: string; members: string[] }[],
  width: number,
) {
  const add = (sum: Amount, more: Amount) => {
    sum.tokens += more.tokens
    sum.dollars += more.dollars
  }
  const keys = Object.keys(stats.days)
    .filter(key => key >= from && amounts(stats.days[key]!).total.tokens > 0)
    .sort()
  const isWeekly = keys.length > MAX_BARS
  const byStart = new Map<string, Bar>()
  for (const key of keys) {
    const day = parseDay(key)
    const date = isWeekly ? addDays(day, -day.getDay()) : day
    const start = dayKey(date)
    let bar = byStart.get(start)
    if (!bar) {
      bar = { date, parts: series.map(() => ({ tokens: 0, dollars: 0 })), total: { tokens: 0, dollars: 0 } }
      byStart.set(start, bar)
    }
    const { models, total } = amounts(stats.days[key]!)
    add(bar.total, total)
    for (const [i, { members }] of series.entries())
      for (const name of members) if (models[name]) add(bar.parts[i]!, models[name])
  }
  const bars = [...byStart.values()].slice(-MAX_BARS)
  if (bars.length === 0) return undefined

  const top = 9
  const tall = Math.round(Math.max(143, Math.min(280, width / 4)))
  const height = top + tall + 38
  const most = Math.max(...bars.map(b => b.total.tokens))
  const step = scaleStep(most)
  const steps = Math.ceil(most / step)
  const ticks = Array.from({ length: steps + 1 }, (_, i) =>
    i === 0 ? '0' : compact(t, i * step).replace(`${t.separators[1]}0`, ''),
  )
  const left = Math.max(...ticks.map(l => l.length)) * 7.6 + 8
  const label = (x: number, y: number, anchor: string, text: string) =>
    `<text x="${x.toFixed(1)}" y="${y.toFixed(1)}" fill="${MUTED}" text-anchor="${anchor}">${escape(text)}</text>`
  const axis = ticks.map((text, i) => label(left - 8, top + tall - (i / steps) * tall + 4, 'end', text))

  // Fewer than seven bars keep the width seven would have.
  const slot = (width - left) / bars.length
  const barWidth = Math.min(slot, (width - left) / 7) / 1.3
  const radius = Math.min(3, barWidth / 3)
  const stacks: string[] = []
  const tips: string[] = []
  bars.forEach((bar, i) => {
    const x = left + slot * i + (slot - barWidth) / 2
    let y = top + tall
    const parts: string[] = []
    bar.parts.forEach((part, s) => {
      const h = (part.tokens / (steps * step)) * tall
      if (h < 0.05) return
      y -= h
      const gap = h > 2 ? 1 : 0
      parts.push(`<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${barWidth.toFixed(1)}" height="${(h - gap).toFixed(1)}" fill="${MODEL_COLORS[s]}"/>`)
    })
    // Rounds the whole stack at its top; the clip runs on below the axis, so the foot stays square.
    stacks.push(
      `<clipPath id="b${i}"><rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${barWidth.toFixed(1)}" height="${(top + tall - y + radius).toFixed(1)}" rx="${radius.toFixed(1)}"/></clipPath><g clip-path="url(#b${i})">${parts.join('')}</g>`,
    )
    const date = longDate(t, bar.date)
    const lines: TipLine[] = [{ text: isWeekly ? t.weekOf(date) : date, kind: 'm' }]
    const used = bar.parts.flatMap((part, s) => (part.tokens > 0 ? [{ name: series[s]!.name, part }] : []))
    for (const { name, part } of used)
      lines.push({ text: `${name}: ${compact(t, part.tokens)} ${cost(t, part.dollars)}` })
    if (used.length > 1)
      lines.push({ text: `${t.total}: ${compact(t, bar.total.tokens)} ${cost(t, bar.total.dollars)}`, kind: 'b' })
    tips.push(hotspot(left + slot * i, top, slot, tall, { width, height }, lines))
  })

  // Up to eight dates, spread evenly, the first and the last bar's among them.
  const dates = Math.min(8, bars.length)
  const labels = Array.from({ length: dates }, (_, i) => {
    const at = dates === 1 ? 0 : Math.round((i * (bars.length - 1)) / (dates - 1))
    const { date } = bars[at]!
    const x = Math.min(width - 20, Math.max(left + 18, left + slot * (at + 0.5)))
    return label(x, top + tall + 24, 'middle', t.shortDate(date.getDate(), t.months[date.getMonth()] ?? ''))
  })

  return svg(width, height, axis.join('') + stacks.join('') + labels.join('') + tips.join(''))
}

const BLOCKS = ['·', '░', '▒', '▓', '█'] as const

/** The terminal's heatmap in block characters: a month row, then runs of one level per weekday. */
export function blockHeatmap(t: Strings, stats: Stats, today: Date, columns: number) {
  const weeks = Math.max(8, Math.min(53, Math.floor((columns - 4) / 2)))
  const start = gridStart(today, weeks)
  const tokensOn = (d: Date) => {
    const day = stats.days[dayKey(d)]
    return day ? amounts(day).total.tokens : 0
  }
  // Quartiles of the days shown: four characters can't follow a smooth scale.
  const sorted = Array.from({ length: weeks * 7 }, (_, i) => tokensOn(addDays(start, i)))
    .filter(n => n > 0)
    .sort((a, b) => a - b)
  const cuts = [0.25, 0.5, 0.75].map(p => sorted[Math.floor(p * (sorted.length - 1))] ?? 0)

  let months = '    '
  for (let w = 0; w < weeks; w++) {
    const month = addDays(start, w * 7).getMonth()
    const isNew = w > 0 && month !== addDays(start, (w - 1) * 7).getMonth()
    if (isNew && w < weeks - 1) months = months.padEnd(4 + w * 2) + (t.months[month] ?? '')
  }
  const rows = t.weekdays.map((name, weekday) => {
    const runs: { isActive: boolean; text: string }[] = []
    for (let w = 0; w < weeks; w++) {
      const d = addDays(start, w * 7 + weekday)
      if (d > today) break
      const n = tokensOn(d)
      const text = `${BLOCKS[n > 0 ? 1 + cuts.filter(cut => n > cut).length : 0]} `
      const last = runs[runs.length - 1]
      if (last && last.isActive === n > 0) last.text += text
      else runs.push({ isActive: n > 0, text })
    }
    return { label: (weekday % 2 ? name : '').padEnd(4), runs }
  })

  return { months, rows }
}
