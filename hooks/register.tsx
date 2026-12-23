import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import type { Stats, StatsRange, StatsTab } from '../types'
import { MODEL_COLORS, blockHeatmap, drawingWidth, heatmap, modelChart } from './drawings'
import { bookLine, compact, cost, group, stringsFor } from './strings'
import { rangeStart, streaks, summarize } from './summary'
import { collect } from './transcripts'

const PANE = 'stats-heatmap'
const RESCAN_MS = 5 * 60_000
const TILE = '#80808033'

const EMPTY: Stats = { days: {}, scanned: 0, total: 0, isScanning: false, updatedAt: 0 }

const stats = atom({ plugin: 'stats-heatmap', key: 'stats' } as const, EMPTY, { shape: 'stats-3' })
const tabRef = { plugin: 'stats-heatmap', key: 'tab' } as const
const rangeRef = { plugin: 'stats-heatmap', key: 'range' } as const

let isScanning = false

async function scan($: EngineInterface) {
  if (isScanning) return
  isScanning = true
  try {
    const days = await collect($, (scanned, total) =>
      update($, stats, s => ({ ...s, isScanning: true, scanned, total })),
    )
    const updatedAt = await $.clock.now()
    await update($, stats, s => ({ ...s, days, updatedAt }))
  } finally {
    isScanning = false
    await update($, stats, s => ({ ...s, isScanning: false }))
  }
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    await $.command.register({
      name: 'heatmap',
      description: 'Show your Claude Code usage: activity heatmap, tokens, cost and models',
    })
    void scan($)
    $.clock.every(RESCAN_MS, () => void scan($))

    return next(e)
  })

  on('command.run', { command: 'heatmap' }, async $ => {
    await $.ui.open({ id: PANE, title: 'Stats' })
    void scan($)

    return { text: 'Stats pane opened.' }
  })

  on('turn.complete', async ($, e, next) => {
    const result = await next(e)
    void scan($)

    return result
  })

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const { Box, Text, Button } = $.ui.resolve(e)
    const t = stringsFor(await $.settings.read({ key: 'language' }).catch(() => undefined))
    const s = await read($, stats)
    const { value: tab = 'overview' } = await $.state.get(tabRef)
    const { value: range = 'all' } = await $.state.get(rangeRef)
    const today = new Date(await $.clock.now())
    const sum = summarize(s, today, range)

    // The chosen button is filled, the others plain and dim.
    const tabButton = (value: StatsTab, label: string) =>
      tab === value ? (
        <Button key={`tab-${value}`} label={label} onPress={() => void $.state.set(tabRef, value)} />
      ) : (
        <Button key={`tab-${value}`} plain dimColor label={label} onPress={() => void $.state.set(tabRef, value)} />
      )
    const rangeButton = (value: StatsRange, label: string) =>
      range === value ? (
        <Button key={`range-${value}`} label={label} onPress={() => void $.state.set(rangeRef, value)} />
      ) : (
        <Button key={`range-${value}`} plain dimColor label={label} onPress={() => void $.state.set(rangeRef, value)} />
      )
    const header = (
      <Box flexDirection="row" justifyContent="space-between" alignItems="center">
        <Box flexDirection="row" gap={1}>
          {tabButton('overview', t.overview)}
          {tabButton('models', t.models)}
        </Box>
        <Box flexDirection="row" gap={1}>
          {rangeButton('all', t.all)}
          {rangeButton('30', t.days30)}
          {rangeButton('7', t.days7)}
        </Box>
      </Box>
    )
    const footer = (
      <Box flexDirection="row" justifyContent="space-between" alignItems="center">
        <Text dimColor size="caption">
          {s.isScanning && s.total > 0
            ? t.progress(s.scanned, s.total)
            : s.updatedAt
              ? t.updated(new Date(s.updatedAt).toLocaleTimeString())
              : t.reading}
        </Text>
        <Button key="refresh" plain dimColor label={t.refresh} onPress={() => void scan($)} />
      </Box>
    )

    // The five biggest models, and the rest as one.
    const named = sum.models.slice(0, sum.models.length > MODEL_COLORS.length ? MODEL_COLORS.length - 1 : undefined)
    const rest = sum.models.slice(named.length)
    const series = named.map(([name, amount]) => ({ name, members: [name], amount }))
    if (rest.length > 0)
      series.push({
        name: t.other,
        members: rest.map(([name]) => name),
        amount: rest.reduce(
          (a, [, b]) => ({ tokens: a.tokens + b.tokens, dollars: a.dollars + b.dollars }),
          { tokens: 0, dollars: 0 },
        ),
      })
    const legend = (
      <Box flexDirection="column">
        {series.length === 0 && <Text dimColor>{t.noModels}</Text>}
        {series.map(({ name, amount }, i) => (
          <Box flexDirection="row" justifyContent="space-between">
            <Text>
              <Text color={MODEL_COLORS[i]}>■</Text> {name}
            </Text>
            <Box flexDirection="row">
              <Text dimColor tabular>
                {`${compact(t, amount.tokens)} ${cost(t, amount.dollars)}`}
              </Text>
              <Box width={8} justifyContent="flex-end">
                <Text tabular>
                  {`${((amount.tokens / sum.total.tokens) * 100).toFixed(1).replace('.', t.separators[1])}%`}
                </Text>
              </Box>
            </Box>
          </Box>
        ))}
      </Box>
    )
    const peakHour = sum.peakHour === undefined ? '–' : t.hour(sum.peakHour)

    // The terminal draws no Svg: a heatmap in block characters, and the figures as lines.
    if (e.surface === 'terminal') {
      const map = blockHeatmap(t, s, today, e.props.bodyColumns ?? 60)
      const { current, longest } = streaks(s, today)
      return (
        <Box flexDirection="column" gap={1}>
          {header}
          {tab === 'models' ? (
            legend
          ) : (
            <Box flexDirection="column" gap={1}>
              <Box flexDirection="column">
                <Text dimColor>{map.months}</Text>
                {map.rows.map(row => (
                  <Text>
                    <Text dimColor>{row.label}</Text>
                    {row.runs.map(run => (
                      <Text color={run.isActive ? 'claude' : 'subtle'}>{run.text}</Text>
                    ))}
                  </Text>
                ))}
              </Box>
              <Box flexDirection="column">
                <Text>
                  {t.totalTokens} <Text bold>{`${compact(t, sum.total.tokens)} ${cost(t, sum.total.dollars)}`}</Text>
                </Text>
                <Text>
                  {t.messages} <Text bold>{group(t, sum.messages)}</Text> · {t.sessions}{' '}
                  <Text bold>{group(t, sum.sessions)}</Text>
                </Text>
                <Text>
                  {t.activeDays} <Text bold>{group(t, sum.activeDays)}</Text> · {t.streak(current, longest)}
                </Text>
                <Text>
                  {t.peakHour} <Text bold>{peakHour}</Text> · {t.favoriteModel} <Text bold>{sum.favorite ?? '–'}</Text>
                </Text>
              </Box>
            </Box>
          )}
          {footer}
        </Box>
      )
    }

    const { Svg } = $.ui.resolve(e)
    const from = rangeStart(today, range)
    const figure = (label: string, value: string) => (
      <Box flexDirection="column" flexGrow={1} width="30%" paddingX={1} paddingY="xs" borderStyle="round" borderColor={TILE} backgroundColor={TILE}>
        <Text dimColor size="footnote">
          {label}
        </Text>
        <Text weight="semibold">{value}</Text>
      </Box>
    )
    const book = bookLine(t, sum.total.tokens, today)
    const width = drawingWidth(e.props.bodyColumns)
    const chart = tab === 'models' ? modelChart(t, s, from, series, width) : undefined
    const map = heatmap(t, s, today, from, width)

    return (
      <Box flexDirection="column" gap="md">
        {header}
        {tab === 'models' ? (
          <Box flexDirection="column" gap="sm">
            {chart && <Svg source={chart.source} height={chart.height} isInteractive alt={t.chartAlt} />}
            {legend}
          </Box>
        ) : (
          <Box flexDirection="column" gap="sm">
            <Box flexDirection="column" gap="xs">
              <Box flexDirection="row" gap="xs">
                {figure(t.totalTokens, `${compact(t, sum.total.tokens)} ${cost(t, sum.total.dollars)}`)}
                {figure(t.messages, group(t, sum.messages))}
                {figure(t.sessions, group(t, sum.sessions))}
              </Box>
              <Box flexDirection="row" gap="xs">
                {figure(t.activeDays, group(t, sum.activeDays))}
                {figure(t.peakHour, peakHour)}
                {figure(t.favoriteModel, sum.favorite ?? '–')}
              </Box>
            </Box>
            <Svg source={map.source} height={map.height} isInteractive alt={t.heatmapAlt} />
            {book && (
              <Text dimColor size="footnote">
                {book}
              </Text>
            )}
          </Box>
        )}
        {footer}
      </Box>
    )
  })
}
