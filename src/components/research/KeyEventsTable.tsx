'use client'
import {
  eventBadgeColour,
  eventDayOfYear,
  eventGddOn,
  formatEventDay,
  formatGdd,
  type EventCurves,
  type EventMarker,
} from '@/lib/key-event-annotations'

interface KeyEventsTableProps {
  /** The events to list (any order); only years in `years` are shown. */
  events: EventMarker[]
  /** The years to show, one column each, in the chart's order. */
  years: number[]
  /** The order the chart coloured its years in (the year swatches match the curves). */
  chartYearOrder: number[]
  /** Each year's daily accumulation curve, for the GDD on each event's date. */
  curves: EventCurves
  /** The type numbers shown on the chart's markers (numberEventTypes). */
  typeNumbers: Map<string, number>
}

interface Cell {
  date: string
  day: number
  gdd: number | null
}

/** "17 days later · +45 GDD": latest year minus earliest, only shown with exactly two years. */
function differenceText(earlier: Cell | undefined, later: Cell | undefined) {
  if (!earlier || !later) return '—'
  const days = later.day - earlier.day
  const dayPart =
    days === 0 ? 'Same day' : `${Math.abs(days)} ${Math.abs(days) === 1 ? 'day' : 'days'} ${days > 0 ? 'later' : 'earlier'}`
  if (earlier.gdd === null || later.gdd === null) return dayPart
  const diff = Math.round((later.gdd - earlier.gdd) * 10) / 10
  const gddPart = diff === 0 ? 'same GDD' : `${diff > 0 ? '+' : '−'}${formatGdd(Math.abs(diff))} GDD`
  return `${dayPart} · ${gddPart}`
}

function cellText(cell: Cell | undefined) {
  if (!cell) return '—'
  return cell.gdd === null
    ? formatEventDay(cell.date, false)
    : `${formatEventDay(cell.date, false)} · ${formatGdd(cell.gdd)} GDD`
}

/**
 * Key events by type and year: one row per event type (in the chart's number order), one column per year, and the
 * difference when exactly two years are shown. A real table from 640px; stacked rows on a phone, with no sideways
 * scrolling (mobile-screen contract).
 */
export default function KeyEventsTable({ events, years, chartYearOrder, curves, typeNumbers }: KeyEventsTableProps) {
  // The earliest event of each type in each shown year
  const cells = new Map<string, Map<number, Cell>>()
  for (const evt of events) {
    if (!years.includes(evt.year) || !typeNumbers.has(evt.type)) continue
    const day = eventDayOfYear(evt.event_date)
    const byYear = cells.get(evt.type) ?? new Map<number, Cell>()
    const known = byYear.get(evt.year)
    if (!known || day < known.day) {
      byYear.set(evt.year, { date: evt.event_date, day, gdd: eventGddOn(curves[evt.year], evt.event_date) })
    }
    cells.set(evt.type, byYear)
  }

  const rows = [...cells.keys()]
    .map(type => ({ type, number: typeNumbers.get(type) ?? 0, byYear: cells.get(type)! }))
    .sort((a, b) => a.number - b.number)
  if (rows.length === 0) return null

  const ascending = [...years].sort((a, b) => a - b)
  const showDifference = years.length === 2

  // The number belongs to the type, not a year: one neutral badge (white on gray-700 is about 10:1)
  const badge = (number: number) => (
    <span className="inline-flex min-w-6 shrink-0 items-center justify-center rounded-full px-1.5 py-0.5 text-sm font-bold text-white tabular-nums bg-gray-700">
      {number}
    </span>
  )
  const swatch = (year: number) => (
    <span
      aria-hidden="true"
      className="inline-block size-3 shrink-0 rounded-full"
      style={{ backgroundColor: eventBadgeColour(year, chartYearOrder) }}
    />
  )

  return (
    <>
      {/* Phone: stacked rows */}
      <ol className="sm:hidden space-y-3">
        {rows.map(row => (
          <li key={row.type} className="text-sm">
            <div className="flex items-center gap-2">
              {badge(row.number)}
              <span className="font-medium text-foreground">{row.type}</span>
            </div>
            <dl className="mt-1 ml-8 space-y-0.5">
              {years.map(year => (
                <div key={year} className="flex items-center gap-2">
                  <dt className="flex items-center gap-1.5 w-14 shrink-0 text-text-secondary tabular-nums">
                    {swatch(year)}
                    {year}
                  </dt>
                  <dd className="text-foreground tabular-nums">{cellText(row.byYear.get(year))}</dd>
                </div>
              ))}
              {showDifference && (
                <div className="flex items-center gap-2">
                  <dt className="sr-only">Difference</dt>
                  <dd className="text-text-secondary tabular-nums">
                    {differenceText(row.byYear.get(ascending[0]), row.byYear.get(ascending[1]))}
                  </dd>
                </div>
              )}
            </dl>
          </li>
        ))}
      </ol>

      {/* 640px and wider: a real table */}
      <table className="hidden sm:table w-full text-sm">
        <thead>
          <tr className="border-b border-border text-left text-text-secondary">
            <th scope="col" className="py-2 pr-2 font-medium">#</th>
            <th scope="col" className="py-2 pr-3 font-medium">Event</th>
            {years.map(year => (
              <th key={year} scope="col" className="py-2 pr-3 font-medium">
                <span className="inline-flex items-center gap-1.5 text-foreground tabular-nums">
                  {swatch(year)}
                  {year}
                </span>
              </th>
            ))}
            {showDifference && <th scope="col" className="py-2 font-medium">Difference</th>}
          </tr>
        </thead>
        <tbody>
          {rows.map(row => (
            <tr key={row.type} className="border-b border-border last:border-b-0">
              <td className="py-2 pr-2">{badge(row.number)}</td>
              <th scope="row" className="py-2 pr-3 text-left font-medium text-foreground">{row.type}</th>
              {years.map(year => (
                <td key={year} className="py-2 pr-3 text-foreground tabular-nums">{cellText(row.byYear.get(year))}</td>
              ))}
              {showDifference && (
                <td className="py-2 text-text-secondary tabular-nums">
                  {differenceText(row.byYear.get(ascending[0]), row.byYear.get(ascending[1]))}
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </>
  )
}
