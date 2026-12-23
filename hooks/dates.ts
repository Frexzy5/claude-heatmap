const pad = (n: number) => String(n).padStart(2, '0')

/** The local day as YYYY-MM-DD. */
export const dayKey = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`

export const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n)

export function parseDay(key: string) {
  const [y = 0, m = 1, d = 1] = key.split('-').map(Number)
  return new Date(y, m - 1, d)
}

/** The Sunday that opens a grid of `weeks` columns ending in this week. */
export const gridStart = (today: Date, weeks: number) =>
  addDays(today, -today.getDay() - (weeks - 1) * 7)
