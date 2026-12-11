// Chart.js annotations for key events on the GDD charts. Shared by the signed-in Research screens
// (KeyEventsOverlay: GDD Data and Foraging Hours) and the public research embed (PublicGDDTab).
// See docs/features/key-events-multi-year-plan.md.

// Colours for different years — must match the charts' palette (GDDDataTab, PublicGDDTab, ForagingHoursTab).
// `badge` is the -700 shade for white numbers (at least 5:1); the -600 `border` gives only 3.3:1 on green.
const YEAR_COLORS = [
  { bg: 'rgba(34, 197, 94, 0.8)', border: 'rgb(22, 163, 74)', badge: 'rgb(21, 128, 61)' },
  { bg: 'rgba(249, 115, 22, 0.8)', border: 'rgb(234, 88, 12)', badge: 'rgb(194, 65, 12)' },
  { bg: 'rgba(59, 130, 246, 0.8)', border: 'rgb(37, 99, 235)', badge: 'rgb(29, 78, 216)' },
  { bg: 'rgba(168, 85, 247, 0.8)', border: 'rgb(147, 51, 234)', badge: 'rgb(126, 34, 206)' },
  { bg: 'rgba(236, 72, 153, 0.8)', border: 'rgb(219, 39, 119)', badge: 'rgb(190, 24, 93)' },
]

/** Faint neutral line joining the same event type across years. */
const JOIN_COLOUR = 'rgba(107, 114, 128, 0.4)'
/** Weekly category axis: tick i is day 1 + 7i. */
const DAYS_PER_TICK = 7

/** The fields an event needs: its date (YYYY-MM-DD), year and type name. */
export interface EventMarker {
  event_date: string
  year: number
  type: string
}

/** One day of a year's accumulation curve (cumulative GDD on that day of the year). */
export interface CurvePoint {
  dayOfYear: number
  gdd: number
}

/** Daily accumulation curves by year, as the charts draw them. */
export type EventCurves = Record<number, CurvePoint[]>

export interface EventAnnotationOptions {
  /**
   * 'names' (default): a full-height line per event, labelled with its type (charts without a GDD axis).
   * 'markers': a numbered marker on the event's own year curve (needs `curves`), joined across years.
   */
  labels?: 'names' | 'markers'
  /** Markers only: each year's daily accumulation curve. A year without a curve draws no markers. */
  curves?: EventCurves
  /** The number of each event type (from numberEventTypes); worked out from the events when left out. */
  typeNumbers?: Map<string, number>
}

/** Day of the year (1 = 1 January) of a YYYY-MM-DD date, parsed by hand to avoid UTC/local shifts. */
export function eventDayOfYear(eventDateStr: string) {
  const [y, m, d] = eventDateStr.split('-').map(Number)
  return Math.round((Date.UTC(y, m - 1, d) - Date.UTC(y, 0, 1)) / 86400000) + 1
}

/** Index of the weekly x-axis tick nearest an event's date (ticks are day 1, 8, 15, ...). */
function eventTickIndex(eventDateStr: string) {
  return Math.round((eventDayOfYear(eventDateStr) - 1) / DAYS_PER_TICK)
}

/** The cumulative GDD on an event's date, or null when the curve is missing or has no point for that day. */
export function eventGddOn(curve: CurvePoint[] | undefined, eventDateStr: string): number | null {
  if (!curve) return null
  const day = eventDayOfYear(eventDateStr)
  const point = curve.find(p => p.dayOfYear === day)
  return point && Number.isFinite(point.gdd) ? point.gdd : null
}

/** GDD as the charts' data holds it (one decimal at most), e.g. "455" or "1,234.5". */
export function formatGdd(gdd: number) {
  return gdd.toLocaleString('en-GB', { maximumFractionDigits: 1 })
}

/** "19 Apr 2026" (or "19 Apr" without the year) from YYYY-MM-DD, without timezone shifts. */
export function formatEventDay(eventDateStr: string, withYear = true) {
  const [y, m, d] = eventDateStr.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    ...(withYear ? { year: 'numeric' as const } : {}),
    timeZone: 'UTC',
  })
}

/**
 * One number per event type, the same in every year: types sorted by their earliest day of the year across the
 * selected years (ties by name), numbered from 1. A type never has two numbers on one screen.
 */
export function numberEventTypes(events: EventMarker[], selectedYears: number[]) {
  const earliest = new Map<string, number>()
  for (const evt of events) {
    if (!selectedYears.includes(evt.year)) continue
    const day = eventDayOfYear(evt.event_date)
    const known = earliest.get(evt.type)
    if (known === undefined || day < known) earliest.set(evt.type, day)
  }
  const ordered = [...earliest].sort(
    (a, b) => a[1] - b[1] || a[0].localeCompare(b[0], 'en-GB', { sensitivity: 'base' })
  )
  return new Map(ordered.map(([type], i) => [type, i + 1]))
}

/** Builds Chart.js annotation objects for key events (see EventAnnotationOptions for the two modes). */
export function buildEventAnnotations(
  events: EventMarker[],
  selectedYears: number[],
  chartYearOrder: number[],
  options?: EventAnnotationOptions
) {
  const typeNumbers = options?.typeNumbers ?? numberEventTypes(events, selectedYears)
  if (options?.labels === 'markers') {
    return buildMarkerAnnotations(events, selectedYears, chartYearOrder, options.curves ?? {}, typeNumbers)
  }

  const annotations: Record<string, object> = {}
  // Track how many labels land on each tick so overlapping ones can be offset
  const tickLabelCounts: Record<number, number> = {}

  events.forEach((evt, i) => {
    if (!selectedYears.includes(evt.year)) return

    const tickIndex = eventTickIndex(evt.event_date)

    // Offset overlapping labels at the same tick
    const countAtTick = tickLabelCounts[tickIndex] || 0
    tickLabelCounts[tickIndex] = countAtTick + 1

    const colours = yearColours(evt.year, chartYearOrder)
    const number = typeNumbers.get(evt.type)

    annotations[`event_${i}`] = {
      type: 'line' as const,
      xMin: tickIndex,
      xMax: tickIndex,
      borderColor: colours.border,
      borderWidth: countAtTick === 0 ? 1.5 : 0,
      borderDash: [4, 4],
      label: {
        display: true,
        // The type's number as on the GDD chart, so the same event looks the same on every tab
        content: number ? `${number} ${evt.type}` : evt.type,
        position: 'start' as const,
        backgroundColor: colours.bg,
        color: '#fff',
        // 14px for readability (C7b-24); labels on the same day spaced to match
        font: { size: 14 },
        rotation: 270,
        xAdjust: countAtTick * 20,
        padding: { top: 2, bottom: 2, left: 3, right: 3 },
      },
    }
  })

  return annotations
}

interface PlacedMarker {
  year: number
  day: number
  x: number
  gdd: number
}

/**
 * Markers (GDD accumulation charts): each event is a numbered badge at (its exact day, its year's GDD that day) on
 * its own curve, in the year's badge colour. The same type is joined across years by a faint line: a flat line
 * means the event came at the same warmth. Hovering or tapping a marker shows a guide line and a tooltip.
 */
function buildMarkerAnnotations(
  events: EventMarker[],
  selectedYears: number[],
  chartYearOrder: number[],
  curves: EventCurves,
  typeNumbers: Map<string, number>
) {
  const annotations: Record<string, object> = {}
  // Which marker is hovered or tapped: read when the chart draws, so no React re-render is needed
  const hover: { key: string | null } = { key: null }
  const drawn = new Set<string>()
  // The earliest marker of each type in each year, for the joining lines
  const firstByType = new Map<string, Map<number, PlacedMarker>>()
  let n = 0

  for (const evt of events) {
    if (!selectedYears.includes(evt.year)) continue
    // No curve (year not loaded) or a date past its last point (dates are user input): not drawn
    const gdd = eventGddOn(curves[evt.year], evt.event_date)
    const number = typeNumbers.get(evt.type)
    if (gdd === null || number === undefined) continue

    const day = eventDayOfYear(evt.event_date)
    const x = (day - 1) / DAYS_PER_TICK
    // The same type at the same position is drawn once
    const position = `${evt.type}|${x}|${gdd}`
    if (drawn.has(position)) continue
    drawn.add(position)

    const byYear = firstByType.get(evt.type) ?? new Map<number, PlacedMarker>()
    const first = byYear.get(evt.year)
    if (!first || day < first.day) byYear.set(evt.year, { year: evt.year, day, x, gdd })
    firstByType.set(evt.type, byYear)

    const key = `marker_${n++}`
    const colours = yearColours(evt.year, chartYearOrder)
    const isActive = () => hover.key === key
    const onLeftHalf = x < 26

    // Thin guide for the hovered event only (no yMin/yMax: the full chart height)
    annotations[`${key}_guide`] = {
      type: 'line' as const,
      xScaleID: 'x',
      xMin: x,
      xMax: x,
      borderColor: colours.border,
      borderWidth: 1,
      borderDash: [3, 3],
      display: isActive,
      z: 0,
    }

    annotations[key] = {
      type: 'label' as const,
      xScaleID: 'x',
      yScaleID: 'y',
      xValue: x,
      yValue: gdd,
      content: String(number),
      backgroundColor: colours.badge,
      color: '#fff',
      // 14px floor; the white ring keeps the badge apart from the curve it sits on
      font: { size: 14, weight: 'bold' as const },
      padding: { top: 2, bottom: 2, left: 6, right: 6 },
      borderRadius: 12,
      borderColor: '#fff',
      borderWidth: 1.5,
      z: 2,
      // Desktop hover, and a tap on a phone. A tap arrives as mousemove (enter) then click, so click only shows:
      // a toggle would hide the tooltip again straight away. Moving or tapping elsewhere hides it (leave).
      enter: () => { hover.key = key; return true },
      leave: () => { if (hover.key === key) hover.key = null; return true },
      click: () => { hover.key = key; return true },
    }

    // "4 · First drones seen" over "19 Apr 2026 · 455 GDD": two lines so it fits a phone-width chart. Kept inside
    // the chart: it opens towards the middle, and below the marker when the marker is near the top
    const nearTop = (ctx: { chart: { chartArea: { top: number }; scales: Record<string, { getPixelForValue: (v: number) => number }> } }) =>
      ctx.chart.scales.y.getPixelForValue(gdd) - ctx.chart.chartArea.top < 64
    annotations[`${key}_tip`] = {
      type: 'label' as const,
      xScaleID: 'x',
      yScaleID: 'y',
      xValue: x,
      yValue: gdd,
      content: [`${number} · ${evt.type}`, `${formatEventDay(evt.event_date)} · ${formatGdd(gdd)} GDD`],
      position: (ctx: Parameters<typeof nearTop>[0]) => ({
        x: onLeftHalf ? 'start' : 'end',
        y: nearTop(ctx) ? 'start' : 'end',
      }),
      yAdjust: (ctx: Parameters<typeof nearTop>[0]) => (nearTop(ctx) ? 16 : -16),
      backgroundColor: 'rgba(17, 24, 39, 0.94)',
      color: '#fff',
      font: { size: 14 },
      padding: 6,
      borderRadius: 6,
      display: isActive,
      z: 3,
    }
  }

  // Join each type's markers in year order (the earliest event of the type in each year)
  firstByType.forEach((byYear, type) => {
    const points = [...byYear.values()].sort((a, b) => a.year - b.year)
    for (let i = 1; i < points.length; i++) {
      annotations[`join_${type}_${points[i - 1].year}_${points[i].year}`] = {
        type: 'line' as const,
        xScaleID: 'x',
        yScaleID: 'y',
        xMin: points[i - 1].x,
        yMin: points[i - 1].gdd,
        xMax: points[i].x,
        yMax: points[i].gdd,
        borderColor: JOIN_COLOUR,
        borderWidth: 1,
        z: 1,
      }
    }
  })

  return annotations
}

function yearColours(year: number, chartYearOrder: number[]) {
  const yearIdx = chartYearOrder.indexOf(year)
  return YEAR_COLORS[yearIdx >= 0 ? yearIdx % YEAR_COLORS.length : 0]
}

/** A year's badge colour (-700) for white numbers: the chart markers and the events table's year swatches. */
export function eventBadgeColour(year: number, chartYearOrder: number[]) {
  return yearColours(year, chartYearOrder).badge
}
