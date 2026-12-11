import { describe, it, expect } from 'vitest'
import {
  buildEventAnnotations,
  eventDayOfYear,
  eventGddOn,
  numberEventTypes,
  type CurvePoint,
  type EventMarker,
} from '@/lib/key-event-annotations'

/**
 * Key events on the GDD charts (docs/features/key-events-multi-year-plan.md): markers sit on their own year's curve
 * at the exact day, and each event type keeps one number in every year.
 */

/** A daily curve from 1 January to `lastDay`, gaining 2 GDD a day. */
function curve(lastDay: number): CurvePoint[] {
  return Array.from({ length: lastDay }, (_, i) => ({ dayOfYear: i + 1, gdd: (i + 1) * 2 }))
}

type Annotation = Record<string, unknown>

function markersOf(annotations: Record<string, object>) {
  return Object.entries(annotations)
    .filter(([key]) => /^marker_\d+$/.test(key))
    .map(([, value]) => value as Annotation)
}

function joinsOf(annotations: Record<string, object>) {
  return Object.entries(annotations)
    .filter(([key]) => key.startsWith('join_'))
    .map(([, value]) => value as Annotation)
}

describe('eventDayOfYear', () => {
  it('counts 1 January as day 1, including leap years', () => {
    expect(eventDayOfYear('2026-01-01')).toBe(1)
    expect(eventDayOfYear('2026-04-19')).toBe(109)
    expect(eventDayOfYear('2024-12-31')).toBe(366)
  })
})

describe('eventGddOn', () => {
  it('reads the GDD on the event day, or null when the curve has no such day', () => {
    expect(eventGddOn(curve(200), '2026-04-19')).toBe(218)
    expect(eventGddOn(curve(100), '2026-04-19')).toBeNull()
    expect(eventGddOn(undefined, '2026-04-19')).toBeNull()
  })
})

describe('numberEventTypes', () => {
  const events: EventMarker[] = [
    { event_date: '2026-04-19', year: 2026, type: 'First drones seen' },
    { event_date: '2025-04-02', year: 2025, type: 'First drones seen' },
    { event_date: '2026-01-31', year: 2026, type: 'First pollen collected' },
    { event_date: '2025-01-31', year: 2025, type: 'First brood' },
  ]

  it('numbers types by their earliest day across the selected years, ties by name', () => {
    const numbers = numberEventTypes(events, [2025, 2026])
    // First brood and First pollen collected share day 31: alphabetical
    expect([...numbers]).toEqual([
      ['First brood', 1],
      ['First pollen collected', 2],
      ['First drones seen', 3],
    ])
  })

  it('gives a type one number, whichever years are selected', () => {
    const both = numberEventTypes(events, [2025, 2026])
    const only2026 = numberEventTypes(events, [2026])
    expect(both.get('First drones seen')).toBe(3)
    expect(only2026.get('First drones seen')).toBe(2)
    // Never two types on one number
    expect(new Set(both.values()).size).toBe(both.size)
    expect(only2026.has('First brood')).toBe(false)
  })
})

describe('buildEventAnnotations in markers mode', () => {
  const events: EventMarker[] = [
    { event_date: '2025-04-02', year: 2025, type: 'First drones seen' },
    { event_date: '2026-04-19', year: 2026, type: 'First drones seen' },
    { event_date: '2026-05-03', year: 2026, type: 'First capped swarm cell' },
  ]
  const curves = { 2025: curve(365), 2026: curve(200) }

  it('places each marker at the exact day and its year curve GDD', () => {
    const annotations = buildEventAnnotations(events, [2025, 2026], [2025, 2026], { labels: 'markers', curves })
    const markers = markersOf(annotations)
    expect(markers).toHaveLength(3)
    const drones2026 = markers.find(m => m.yValue === 218)
    expect(drones2026).toBeDefined()
    // Day 109 on a weekly axis (tick i = day 1 + 7i)
    expect(drones2026!.xValue).toBeCloseTo((109 - 1) / 7, 6)
    expect(drones2026!.yScaleID).toBe('y')
    // The type number, the same as numberEventTypes gives it
    expect(drones2026!.content).toBe('1')
  })

  it('draws nothing for a year without a curve or a date past the curve', () => {
    const late: EventMarker[] = [...events, { event_date: '2026-09-01', year: 2026, type: 'Ivy flow start' }]
    const annotations = buildEventAnnotations(late, [2025, 2026], [2025, 2026], { labels: 'markers', curves: { 2026: curve(200) } })
    // 2025 has no curve; 1 September 2026 is after day 200
    expect(markersOf(annotations)).toHaveLength(2)
  })

  it('joins the same type across consecutive years, and only selected years', () => {
    const both = buildEventAnnotations(events, [2025, 2026], [2025, 2026], { labels: 'markers', curves })
    const joins = joinsOf(both)
    expect(joins).toHaveLength(1)
    expect(joins[0]).toMatchObject({ yMin: eventGddOn(curves[2025], '2025-04-02'), yMax: 218 })

    const one = buildEventAnnotations(events, [2026], [2025, 2026], { labels: 'markers', curves })
    expect(joinsOf(one)).toHaveLength(0)
  })

  it('draws the same type at the same position once', () => {
    const doubled = [...events, { event_date: '2026-04-19', year: 2026, type: 'First drones seen' }]
    const annotations = buildEventAnnotations(doubled, [2025, 2026], [2025, 2026], { labels: 'markers', curves })
    expect(markersOf(annotations)).toHaveLength(3)
  })
})

describe('buildEventAnnotations in names mode', () => {
  it('labels each line with the type number and name', () => {
    const events: EventMarker[] = [{ event_date: '2026-04-19', year: 2026, type: 'First drones seen' }]
    const annotations = buildEventAnnotations(events, [2026], [2026])
    const line = annotations.event_0 as { label: { content: string } }
    expect(line.label.content).toBe('1 First drones seen')
  })
})
