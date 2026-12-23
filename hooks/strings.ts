/** The pane's words and number formats, one set per language. */
export type Strings = {
  overview: string
  models: string
  all: string
  days30: string
  days7: string
  totalTokens: string
  messages: string
  sessions: string
  activeDays: string
  peakHour: string
  favoriteModel: string
  refresh: string
  other: string
  total: string
  noActivity: string
  noModels: string
  reading: string
  heatmapAlt: string
  chartAlt: string
  months: readonly string[]
  /** Sunday first. */
  weekdays: readonly string[]
  /** Thousands separator, then decimal separator. */
  separators: readonly [string, string]
  /** Suffixes for 1e3, 1e6, 1e9 and 1e12. */
  units: readonly [string, string, string, string]
  dollars: (amount: string) => string
  hour: (hour: number) => string
  progress: (done: number, total: number) => string
  updated: (time: string) => string
  date: (weekday: string, day: number, month: string, year: number) => string
  shortDate: (day: number, month: string) => string
  weekOf: (date: string) => string
  tokens: (n: string) => string
  messageCount: (n: string, isOne: boolean) => string
  sessionCount: (n: string, isOne: boolean) => string
  streak: (current: number, longest: number) => string
  sameAs: (book: string) => string
  timesAs: (times: string, book: string) => string
  /** Titles in the order of BOOKS. */
  books: readonly string[]
}

const en: Strings = {
  overview: 'Overview',
  models: 'Models',
  all: 'All',
  days30: '30d',
  days7: '7d',
  totalTokens: 'Total tokens',
  messages: 'Messages',
  sessions: 'Sessions',
  activeDays: 'Active days',
  peakHour: 'Peak hour',
  favoriteModel: 'Favorite model',
  refresh: 'Refresh',
  other: 'Other',
  total: 'Total',
  noActivity: 'No activity',
  noModels: 'No model usage in this period.',
  reading: 'Reading your transcripts…',
  heatmapAlt: 'Tokens per day over the last 26 weeks; darker means more',
  chartAlt: 'Tokens per day, by model',
  months: 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' '),
  weekdays: 'Sun Mon Tue Wed Thu Fri Sat'.split(' '),
  separators: [',', '.'],
  units: ['k', 'M', 'B', 'T'],
  dollars: amount => `$${amount}`,
  hour: h => `${h % 12 || 12} ${h < 12 ? 'AM' : 'PM'}`,
  progress: (done, total) => `Reading transcripts… ${done}/${total}`,
  updated: time => `Updated ${time}`,
  date: (weekday, day, month, year) => `${weekday}, ${month} ${day}, ${year}`,
  shortDate: (day, month) => `${month} ${day}`,
  weekOf: date => `Week of ${date}`,
  tokens: n => `${n} tokens`,
  messageCount: (n, isOne) => `${n} ${isOne ? 'message' : 'messages'}`,
  sessionCount: (n, isOne) => `${n} ${isOne ? 'session' : 'sessions'}`,
  streak: (current, longest) => `Streak ${current} (longest ${longest})`,
  sameAs: book => `You’ve used about as many tokens as ${book}.`,
  timesAs: (times, book) => `You’ve used about ${times}× as many tokens as ${book}.`,
  books: ['The Little Prince', 'Animal Farm', 'Brave New World', 'The Hobbit', 'Moby-Dick', 'War and Peace'],
}

const de: Strings = {
  overview: 'Übersicht',
  models: 'Modelle',
  all: 'Alle',
  days30: '30 T.',
  days7: '7 T.',
  totalTokens: 'Tokens gesamt',
  messages: 'Nachrichten',
  sessions: 'Sitzungen',
  activeDays: 'Aktive Tage',
  peakHour: 'Spitzenstunde',
  favoriteModel: 'Lieblingsmodell',
  refresh: 'Aktualisieren',
  other: 'Andere',
  total: 'Gesamt',
  noActivity: 'Keine Aktivität',
  noModels: 'Keine Modellnutzung in diesem Zeitraum.',
  reading: 'Deine Transkripte werden gelesen …',
  heatmapAlt: 'Tokens pro Tag in den letzten 26 Wochen; dunkler heißt mehr',
  chartAlt: 'Tokens pro Tag nach Modell',
  months: 'Jan Feb Mär Apr Mai Jun Jul Aug Sep Okt Nov Dez'.split(' '),
  weekdays: 'So Mo Di Mi Do Fr Sa'.split(' '),
  separators: ['.', ','],
  units: [' Tsd.', ' Mio.', ' Mrd.', ' Bio.'],
  dollars: amount => `${amount} $`,
  hour: h => `${h} Uhr`,
  progress: (done, total) => `Transkripte werden gelesen … ${done}/${total}`,
  updated: time => `Aktualisiert ${time}`,
  date: (weekday, day, month, year) => `${weekday}, ${day}. ${month} ${year}`,
  shortDate: (day, month) => `${day}. ${month}`,
  weekOf: date => `Woche ab ${date}`,
  tokens: n => `${n} Tokens`,
  messageCount: (n, isOne) => `${n} ${isOne ? 'Nachricht' : 'Nachrichten'}`,
  sessionCount: (n, isOne) => `${n} ${isOne ? 'Sitzung' : 'Sitzungen'}`,
  streak: (current, longest) => `Serie ${current} (längste ${longest})`,
  sameAs: book => `Du hast etwa so viele Tokens verbraucht, wie in „${book}“ stecken.`,
  timesAs: (times, book) => `Du hast etwa ${times}-mal so viele Tokens verbraucht, wie in „${book}“ stecken.`,
  books: ['Der kleine Prinz', 'Farm der Tiere', 'Schöne neue Welt', 'Der Hobbit', 'Moby-Dick', 'Krieg und Frieden'],
}

/** Rough token counts of the books above. */
const BOOKS = [22_000, 39_000, 83_000, 123_000, 268_000, 730_000]

/**
 * Claude Code's own `language` setting decides ("german", "de", ...); without
 * one, the system's locale. Every language but German gets English.
 */
export function stringsFor(setting: unknown): Strings {
  const language =
    typeof setting === 'string' && setting.trim() !== ''
      ? setting.trim()
      : Intl.DateTimeFormat().resolvedOptions().locale

  return /^(de$|de[-_]|german|deutsch)/i.test(language) ? de : en
}

/** 1049952 → "1,049,952" */
export const group = (t: Strings, n: number) =>
  String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, t.separators[0])

/** 15420000000 → "15.4B", 2300 → "2.3k" */
export function compact(t: Strings, n: number) {
  for (const [i, size] of [[3, 1e12], [2, 1e9], [1, 1e6], [0, 1e3]] as const)
    if (n >= size) return (n / size).toFixed(1).replace('.', t.separators[1]) + t.units[i]

  return group(t, n)
}

/** Shortened from a thousand dollars up, whole from ten, cents below. */
export function cost(t: Strings, n: number) {
  if (n > 0 && n < 0.005) return `< ${t.dollars((0.01).toFixed(2).replace('.', t.separators[1]))}`
  const amount = n >= 1000 ? compact(t, n) : n >= 10 ? group(t, n) : n.toFixed(2).replace('.', t.separators[1])

  return `≈ ${t.dollars(amount)}`
}

/** A comparison with a book, another one each day; none for very few tokens. */
export function bookLine(t: Strings, tokens: number, today: Date) {
  const fitting = BOOKS.filter(size => tokens >= size).length
  if (fitting === 0) return undefined
  const pick = Math.floor(today.getTime() / 86_400_000) % fitting
  const times = Math.floor(tokens / (BOOKS[pick] ?? 1))
  const book = t.books[pick] ?? ''

  return times < 2 ? t.sameAs(book) : t.timesAs(group(t, times), book)
}
