// Chart.js annotations for key events on the GDD accumulation chart. Shared by the signed-in
// Research → GDD Data screen (KeyEventsOverlay) and the public research embed (PublicGDDTab).

// Colours for different years — must match the charts' palette (GDDDataTab, PublicGDDTab)
const YEAR_COLORS = [
  { bg: 'rgba(34, 197, 94, 0.8)', border: 'rgb(22, 163, 74)' },
  { bg: 'rgba(249, 115, 22, 0.8)', border: 'rgb(234, 88, 12)' },
  { bg: 'rgba(59, 130, 246, 0.8)', border: 'rgb(37, 99, 235)' },
  { bg: 'rgba(168, 85, 247, 0.8)', border: 'rgb(147, 51, 234)' },
  { bg: 'rgba(236, 72, 153, 0.8)', border: 'rgb(219, 39, 119)' },
]

/** The fields an event line needs: its date (YYYY-MM-DD), year and type name. */
export interface EventMarker {
  event_date: string
  year: number
  type: string
}

export interface EventAnnotationOptions {
  /** 'names' (default): each line labelled with its event type. 'numbers': labelled 1, 2, 3 … in array order. */
  labels?: 'names' | 'numbers'
  /** Numbers only: the fewest ticks between two labels in the same row before the later one drops a row (default 3). */
  minLabelGapTicks?: number
}

/** Index of the x-axis tick nearest an event's date (ticks are day 1, 8, 15, ... step 7). */
function eventTickIndex(eventDateStr: string) {
  // Parse manually to avoid UTC-vs-local timezone mismatch
  const [y, m, d] = eventDateStr.split('-').map(Number)
  const eventDate = new Date(y, m - 1, d)
  const dayOfYear = Math.floor(
    (eventDate.getTime() - new Date(y, 0, 0).getTime()) / 86400000
  )
  return Math.round((dayOfYear - 1) / 7)
}

/**
 * Builds Chart.js annotation objects for key events.
 * The accumulation x-axis uses category indices where each index = dayNumber (1, 8, 15, ... step 7).
 */
export function buildEventAnnotations(
  events: EventMarker[],
  selectedYears: number[],
  chartYearOrder: number[],
  options?: EventAnnotationOptions
) {
  if (options?.labels === 'numbers') {
    return buildNumberedAnnotations(events, selectedYears, chartYearOrder, options.minLabelGapTicks ?? 3)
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

    const yearIdx = chartYearOrder.indexOf(evt.year)
    const colorIdx = yearIdx >= 0 ? yearIdx % YEAR_COLORS.length : 0

    annotations[`event_${i}`] = {
      type: 'line' as const,
      xMin: tickIndex,
      xMax: tickIndex,
      borderColor: YEAR_COLORS[colorIdx].border,
      borderWidth: countAtTick === 0 ? 1.5 : 0,
      borderDash: [4, 4],
      label: {
        display: true,
        content: evt.type,
        position: 'start' as const,
        backgroundColor: YEAR_COLORS[colorIdx].bg,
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

/**
 * Numbered labels (public research embed): event n in the array is labelled "n", so a list in the same order can
 * name it. Every event gets its own line. Labels sit upright at the top of the chart and stack downwards so none
 * overlap: each takes the lowest row where every label already placed is at least minLabelGapTicks ticks away
 * (for dates in order this is "the row's last label is far enough to the left"; with several years the list
 * starts again in January, so the whole row is checked).
 */
function buildNumberedAnnotations(
  events: EventMarker[],
  selectedYears: number[],
  chartYearOrder: number[],
  minLabelGapTicks: number
) {
  const annotations: Record<string, object> = {}
  // The ticks of the labels placed in each row (row 0 is the top)
  const rows: number[][] = []
  const gap = Math.max(1, minLabelGapTicks)

  events.forEach((evt, i) => {
    if (!selectedYears.includes(evt.year)) return

    const tickIndex = eventTickIndex(evt.event_date)
    let row = rows.findIndex(ticks => ticks.every(t => Math.abs(tickIndex - t) >= gap))
    if (row === -1) row = rows.push([]) - 1
    rows[row].push(tickIndex)

    // The line's own (solid) colour, so the badge matches its line and reads better than the translucent fill
    const colour = eventYearColour(evt.year, chartYearOrder)

    annotations[`event_${i}`] = {
      type: 'line' as const,
      xMin: tickIndex,
      xMax: tickIndex,
      borderColor: colour,
      borderWidth: 1.5,
      borderDash: [4, 4],
      label: {
        display: true,
        content: String(i + 1),
        position: 'start' as const,
        rotation: 0,
        backgroundColor: colour,
        color: '#fff',
        // 14px: the app's text floor (the brief's 13px is below it); two digits still fit the 26px badge width
        font: { size: 14, weight: 'bold' as const },
        padding: { top: 3, bottom: 3, left: 5, right: 5 },
        borderRadius: 4,
        yAdjust: row * 22,
      },
    }
  })

  return annotations
}

/** A year's colour (solid), for anything that must match its event lines, e.g. the embed's numbered list badges. */
export function eventYearColour(year: number, chartYearOrder: number[]) {
  const yearIdx = chartYearOrder.indexOf(year)
  return YEAR_COLORS[yearIdx >= 0 ? yearIdx % YEAR_COLORS.length : 0].border
}
