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

/**
 * Builds Chart.js annotation objects for key events.
 * The accumulation x-axis uses category indices where each index = dayNumber (1, 8, 15, ... step 7).
 */
export function buildEventAnnotations(
  events: EventMarker[],
  selectedYears: number[],
  chartYearOrder: number[]
) {
  const annotations: Record<string, object> = {}
  // Track how many labels land on each tick so overlapping ones can be offset
  const tickLabelCounts: Record<number, number> = {}

  events.forEach((evt, i) => {
    if (!selectedYears.includes(evt.year)) return

    // Parse manually to avoid UTC-vs-local timezone mismatch
    const [y, m, d] = evt.event_date.split('-').map(Number)
    const eventDate = new Date(y, m - 1, d)
    const dayOfYear = Math.floor(
      (eventDate.getTime() - new Date(y, 0, 0).getTime()) / 86400000
    )
    // Map to nearest x-axis tick index (ticks are day 1, 8, 15, ... step 7)
    const tickIndex = Math.round((dayOfYear - 1) / 7)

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
