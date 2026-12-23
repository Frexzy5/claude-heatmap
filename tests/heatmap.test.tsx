import type { On } from 'claude-code'
import { expect, mock, test } from 'claude-code/testing'

const NOW = Date.parse('2026-12-13T12:00:00Z')
const ROOT = /projects$/

const user = (at: string, extra = {}) =>
  JSON.stringify({ type: 'user', isSidechain: false, message: { role: 'user', content: 'hi' }, timestamp: at, ...extra })

const reply = (at: string, id: string, model: string, output: number, extra = {}) =>
  JSON.stringify({
    type: 'assistant',
    isSidechain: false,
    message: {
      id,
      model,
      role: 'assistant',
      content: [],
      usage: { input_tokens: 1000, cache_creation_input_tokens: 0, cache_read_input_tokens: 1_000_000, output_tokens: output },
    },
    timestamp: at,
    ...extra,
  })

// Two lines of one reply, the first with a partial count: 1,001,000 + 100,000 tokens, once.
const FIRST = [
  user('2026-12-01T10:00:00.000Z'),
  reply('2026-12-01T10:00:05.000Z', 'msg_aaaaaa', 'claude-opus-5-5', 10),
  reply('2026-12-01T10:00:06.000Z', 'msg_aaaaaa', 'claude-opus-5-5', 100_000),
]
// Forked from the first: it repeats that reply and adds one of its own.
const FORK = [
  user('2026-12-13T09:00:00.000Z'),
  reply('2026-12-01T10:00:06.000Z', 'msg_aaaaaa', 'claude-opus-5-5', 100_000),
  reply('2026-12-13T09:00:05.000Z', 'msg_bbbbbb', 'claude-sonnet-4-5-20250929', 0),
]
const AGENT = [reply('2026-12-13T09:00:09.000Z', 'msg_cccccc', 'claude-haiku-4-5', 0, { isSidechain: true })]

const PANE = {
  plugin: 'stats-heatmap',
  component: 'Pane',
  requestId: 'stats-heatmap',
  props: {
    title: 'Stats',
    isFocused: false,
    bodyColumns: 80,
    placement: 'dock',
    scroll: { offset: 0, bodyRows: 30 },
    view: {},
  },
} as const

const file = (name: string, text: string) =>
  ({ name, kind: 'file', size: text.length, mtimeMs: text.length, isLink: false }) as const
const dir = (name: string) => ({ name, kind: 'dir', size: 0, mtimeMs: 0, isLink: false }) as const

/** A disk with one project; its files can change between scans. */
function fakeDisk(on: On, language: string) {
  const files: Record<string, string> = {
    'a.jsonl': FIRST.join('\n') + '\n',
    'b.jsonl': FORK.join('\n') + '\n',
    'agent-1.jsonl': AGENT.join('\n') + '\n',
  }
  const reads: string[] = []
  mock.store(on)
  on('clock.now', () => ({ value: NOW }))
  on('settings.read', () => ({ value: { language } }))
  on('env.get', (_, e) => ({ value: e.name === 'HOME' ? '/home/me' : undefined }))
  on('fs.list', (_, e) => {
    if (ROOT.test(e.path)) return { value: [dir('project')] }
    if (/project$/.test(e.path))
      return { value: [...['a.jsonl', 'b.jsonl'].filter(n => n in files).map(n => file(n, files[n]!)), dir('b')] }
    return { value: /subagents$/.test(e.path) ? [file('agent-1.jsonl', files['agent-1.jsonl']!)] : [] }
  })
  on('fs.read', (_, e) => {
    const name = e.path.split(/[\\/]/).pop()!
    reads.push(name)
    return { value: files[name]!.slice(e.offset ?? 0, (e.offset ?? 0) + (e.length ?? Infinity)) }
  })

  return { files, reads }
}

test('figures, tabs and ranges on every graphical surface', async ($, on) => {
  fakeDisk(on, 'english')
  for (const surface of ['desktop', 'vscode', 'mobile'] as const) {
    const ui = await $.ui.mount({ ...PANE, surface })
    const text = async (pattern: RegExp) => (await ui.find({ type: 'Text', text: pattern }))?.text
    await ui.press({ key: 'tab-overview' })
    await ui.press({ key: 'range-all' })
    await ui.press({ key: 'refresh' })

    // Opus $2.204, Sonnet $0.303 and the subagent's Haiku $0.101; the fork's copy is not counted.
    expect(await text(/≈/)).toBe('3.1M ≈ $2.61')
    expect(await text(/^6$/)).toBe('6')
    expect(await text(/^Opus/)).toBe('Opus 5.5')
    expect(await text(/as many tokens as/)).toBeDefined()

    await ui.press({ key: 'tab-models' })
    expect(await text(/Sonnet 4\.5/)).toBeDefined()
    expect(await text(/^35\.\d%$/)).toBeDefined()

    await ui.press({ key: 'range-7' })
    expect(await text(/Opus/)).toBeUndefined()
    expect(await text(/^50\.0%$/)).toBeDefined()
    await ui.unmount()
  }
})

test('the drawings are as wide as the pane, at a height of their own', async ($, on) => {
  fakeDisk(on, 'english')
  for (const [bodyColumns, width] of [[60, 480], [130, 1040]] as const) {
    const ui = await $.ui.mount({ ...PANE, surface: 'desktop', props: { ...PANE.props, bodyColumns } })
    await ui.press({ key: 'refresh' })
    for (const tab of ['tab-overview', 'tab-models']) {
      await ui.press({ key: tab })
      const drawing = await ui.find({ type: 'Svg' })
      const { source, height } = drawing!.props as { source: string; height: number }
      expect(source).toMatch(new RegExp(`viewBox="0 0 ${width} ${height}"`))
      expect(source).not.toMatch(/NaN|undefined/)
    }
    await ui.unmount()
  }
})

test('the terminal draws the heatmap in characters', async ($, on) => {
  fakeDisk(on, 'english')
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  await ui.press({ key: 'refresh' })

  expect(await ui.find({ type: 'Text', text: /[░▒▓█]/ })).toBeDefined()
  expect((await ui.find({ type: 'Text', text: /^Total tokens/ }))?.text).toBe('Total tokens 3.1M ≈ $2.61')
  expect((await ui.find({ type: 'Text', text: /^Active days/ }))?.text).toMatch(/Active days 2 · Streak 1 \(longest 1\)/)
  await ui.unmount()
})

test('German where Claude Code is set to German', async ($, on) => {
  fakeDisk(on, 'german')
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.press({ key: 'refresh' })

  expect(await ui.find({ type: 'Text', text: /^Lieblingsmodell$/ })).toBeDefined()
  expect((await ui.find({ type: 'Text', text: /≈/ }))?.text).toBe('3,1 Mio. ≈ 2,61 $')
  await ui.unmount()
})

test('later scans read only what is new, and keep deleted transcripts', async ($, on) => {
  const disk = fakeDisk(on, 'english')
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  const tokens = async () => (await ui.find({ type: 'Text', text: /≈/ }))?.text
  await ui.press({ key: 'refresh' })
  expect(disk.reads.length).toBe(3)

  await ui.press({ key: 'refresh' })
  expect(disk.reads.length).toBe(3)

  // A line still being written waits for its end.
  const line = reply('2026-12-13T09:10:00.000Z', 'msg_dddddd', 'claude-haiku-4-5', 0)
  disk.files['a.jsonl'] += line.slice(0, 40)
  await ui.press({ key: 'refresh' })
  expect(await tokens()).toBe('3.1M ≈ $2.61')
  disk.files['a.jsonl'] += line.slice(40) + '\n'
  await ui.press({ key: 'refresh' })
  expect(await tokens()).toBe('4.1M ≈ $2.71')

  delete disk.files['a.jsonl']
  await ui.press({ key: 'refresh' })
  expect(await tokens()).toBe('4.1M ≈ $2.71')
  await ui.unmount()
})
