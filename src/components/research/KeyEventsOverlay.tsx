'use client'
import { useState, useEffect, useCallback, useMemo, useId } from 'react'
import { supabase } from '@/lib/supabase'
import { CalendarDays, Plus, Pencil, Trash2, Loader2, X } from 'lucide-react'
import Button from '@/components/ui/Button'
import { useToast } from '@/components/ui/Toast'
import { useConfirm } from '@/components/ui/ConfirmDialog'
import CheckboxInput from '@/components/ui/CheckboxInput'
import { buildEventAnnotations, numberEventTypes, type EventCurves, type EventMarker } from '@/lib/key-event-annotations'
import { useSubmitLock } from '@/hooks/useSubmitLock'
import { firstOf } from '@/lib/embed'

export interface KeyEvent {
  id: string
  apiary_id: string
  event_type_id: string
  event_date: string
  year: number
  notes: string | null
  /** Shown on the public research pages for the event's region (type and date only) */
  is_shared: boolean
  dropdown_values: { value: string } | { value: string }[]
}

interface EventTypeOption {
  id: string
  value: string
  /** Only observation types can be shared publicly; management and unclassified types stay private */
  key_event_kind: 'observation' | 'management' | null
  /** What to record for this type ("Record the date …"), shown under the fields; null when none */
  description: string | null
}

interface KeyEventsOverlayProps {
  userId: string
  apiaryId: string | undefined
  selectedYears: number[]
  /** Sorted year list used in the parent chart — needed to match colour indices */
  chartYearOrder: number[]
  /**
   * Each year's daily accumulation curve (GDD charts). Given: numbered markers on the curves; left out: full-height
   * lines labelled with number and name (charts without a GDD axis, such as Foraging Hours).
   */
  curves?: EventCurves
}

/** The event's type name from the joined dropdown value (a to-one embed), or the fallback. */
function eventTypeName(evt: KeyEvent, fallback: string) {
  return firstOf(evt.dropdown_values)?.value ?? fallback
}

export function useKeyEvents({
  userId,
  apiaryId,
  selectedYears,
  chartYearOrder,
  curves,
}: KeyEventsOverlayProps) {
  const toast = useToast()
  const confirm = useConfirm()
  const [events, setEvents] = useState<KeyEvent[]>([])
  const [eventTypes, setEventTypes] = useState<EventTypeOption[]>([])
  const [loading, setLoading] = useState(true)
  // One save at a time: a double tap must not record the event twice (a state flag alone can't stop it)
  const { submitting: saving, run } = useSubmitLock()
  const shareId = useId()
  // Ties each form label to its field, so screen readers name the fields
  const fieldId = useId()
  const [deletingId, setDeletingId] = useState<string | null>(null)

  // Form state
  const [eventDate, setEventDate] = useState('')
  const [eventTypeId, setEventTypeId] = useState('')
  const [notes, setNotes] = useState('')
  const [isShared, setIsShared] = useState(false)
  // Shown until a type is chosen; then only observation types can be shared. A type missing from the
  // list (types still loading, failed to load, or since deactivated) keeps the event's own setting
  // instead of silently unsharing it on save: the public view only passes observations anyway.
  const selectedType = eventTypes.find(t => t.id === eventTypeId)
  const canShare = !selectedType || selectedType.key_event_kind === 'observation'
  // The chosen type's definition, so beekeepers record the same thing (none until a type is chosen)
  const typeDefinition = selectedType?.description?.trim() || null
  const [showForm, setShowForm] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)

  // Fetch event types from dropdown_values
  useEffect(() => {
    const fetchTypes = async () => {
      const { data: values, error } = await supabase
        .from('dropdown_values')
        .select('id, value, key_event_kind, description, dropdown_categories!inner(category_key)')
        .eq('dropdown_categories.category_key', 'key_event_type')
        .eq('is_active', true)
        .order('display_order')

      if (error) {
        console.error('Failed to fetch key event types:', error.message)
        return
      }

      setEventTypes((values || []).map(({ id, value, key_event_kind, description }) => ({ id, value, key_event_kind, description })))
    }
    fetchTypes()
  }, [])

  // Fetch events for selected apiary
  const fetchEvents = useCallback(async (signal?: AbortSignal) => {
    if (!apiaryId) { setLoading(false); return }

    setLoading(true)
    try {
      const { data, error } = await supabase
        .from('key_events')
        .select('id, apiary_id, event_type_id, event_date, year, notes, is_shared, dropdown_values(value)')
        .eq('user_id', userId)
        .eq('apiary_id', apiaryId)
        .order('event_date', { ascending: false })

      if (signal?.aborted) return

      if (error) {
        console.error('Failed to fetch key events:', error.message)
        return
      }

      setEvents((data as KeyEvent[]) || [])
    } catch (err) {
      if (signal?.aborted) return
      console.error('Failed to fetch key events:', err)
    } finally {
      if (!signal?.aborted) setLoading(false)
    }
  }, [userId, apiaryId])

  useEffect(() => {
    const controller = new AbortController()
    fetchEvents(controller.signal)
    return () => controller.abort()
  }, [fetchEvents])

  // Filtered events for display (only selected years)
  const filteredEvents = useMemo(() =>
    events.filter(e => selectedYears.includes(e.year)),
    [events, selectedYears]
  )

  // The events as the chart builder and the events table need them
  const markers = useMemo<EventMarker[]>(
    () => filteredEvents.map(evt => ({ event_date: evt.event_date, year: evt.year, type: eventTypeName(evt, 'Event') })),
    [filteredEvents]
  )
  // One number per event type, the same in every year and on every tab
  const typeNumbers = useMemo(() => numberEventTypes(markers, selectedYears), [markers, selectedYears])

  // Annotations ready for chart consumption
  const annotations = useMemo(() =>
    buildEventAnnotations(markers, selectedYears, chartYearOrder, curves
      ? { labels: 'markers', curves, typeNumbers }
      : { labels: 'names', typeNumbers }),
    [markers, selectedYears, chartYearOrder, curves, typeNumbers]
  )

  const resetForm = () => {
    setEventDate('')
    setEventTypeId('')
    setNotes('')
    setIsShared(false)
    setEditingId(null)
    setShowForm(false)
  }

  const handleEdit = (evt: KeyEvent) => {
    setEditingId(evt.id)
    setEventDate(evt.event_date)
    setEventTypeId(evt.event_type_id)
    setNotes(evt.notes || '')
    setIsShared(evt.is_shared)
    setShowForm(true)
  }

  const handleSave = () => run(saveEvent)

  const saveEvent = async () => {
    if (!eventDate || !eventTypeId || !apiaryId) return

    try {
      const year = parseInt(eventDate.split('-')[0], 10)

      if (editingId) {
        const { data, error } = await supabase
          .from('key_events')
          .update({
            event_type_id: eventTypeId,
            event_date: eventDate,
            year,
            notes: notes.trim() || null,
            is_shared: isShared && canShare,
          })
          .eq('id', editingId)
          .select('id')

        if (error) {
          toast.error('Failed to update event')
          console.error(error.message)
          return
        }
        // RLS or a delete elsewhere can match no row without an error: never claim an update
        // (or a change to sharing) that did not happen
        if (!data || data.length === 0) {
          toast.error('Event not updated: it may have been deleted. Refresh and try again.')
          fetchEvents()
          return
        }

        toast.success('Event updated')
      } else {
        const { error } = await supabase
          .from('key_events')
          .insert({
            user_id: userId,
            apiary_id: apiaryId,
            event_type_id: eventTypeId,
            event_date: eventDate,
            year,
            notes: notes.trim() || null,
            is_shared: isShared && canShare,
          })

        if (error) {
          toast.error('Failed to save event')
          console.error(error.message)
          return
        }

        toast.success('Event recorded')
      }

      resetForm()
      fetchEvents()
    } catch (err) {
      console.error('Failed to save key event:', err)
      toast.error('Failed to save event')
    }
  }

  const handleDelete = async (id: string, description: string) => {
    if (deletingId) return
    // Deleting used to happen on the first tap (C7b-05)
    const confirmed = await confirm({
      title: 'Delete this event?',
      message: `${description} will be removed from the chart. This cannot be undone.`,
      confirmLabel: 'Delete event',
      variant: 'danger',
    })
    if (!confirmed) return
    setDeletingId(id)

    try {
      const { data, error } = await supabase
        .from('key_events')
        .delete()
        .eq('id', id)
        .select('id')

      if (error) {
        toast.error('Failed to delete event')
        return
      }
      // RLS can block a delete without an error: never claim one that did not happen
      if (!data || data.length === 0) {
        toast.error('Event not deleted. Refresh and try again.')
        fetchEvents()
        return
      }

      // Clear edit form if the deleted event was being edited
      if (editingId === id) resetForm()

      toast.success('Event deleted')
      fetchEvents()
    } catch (err) {
      console.error('Failed to delete key event:', err)
      toast.error('Failed to delete event')
    } finally {
      setDeletingId(null)
    }
  }

  const getEventTypeName = (evt: KeyEvent) => eventTypeName(evt, '—')

  return {
    annotations,
    markers,
    typeNumbers,
    events: filteredEvents,
    loading,
    panel: (
      <div className="space-y-3">
        {/* Quick-add toggle */}
        <div className="flex items-center justify-between">
          <span className="text-sm font-medium text-foreground flex items-center gap-1.5">
            <CalendarDays size={14} className="text-text-secondary" />
            Key Events ({filteredEvents.length})
          </span>
          <Button
            onClick={() => {
              if (showForm) { resetForm() } else { setShowForm(true) }
            }}
            className="min-h-12 px-3 py-1 text-sm rounded-lg bg-forest-600 text-white hover:bg-forest-700 transition-colors flex items-center gap-1"
          >
            {showForm ? <X size={12} /> : <Plus size={12} />}
            {showForm ? 'Cancel' : 'Add'}
          </Button>
        </div>

        {/* Inline add form */}
        {showForm && (
          <div className="flex flex-wrap items-end gap-2 p-3 bg-surface-secondary dark:bg-surface-elevated rounded-lg border border-border">
            <div className="space-y-1 max-w-full">
              <label htmlFor={`${fieldId}-date`} className="block text-sm text-text-secondary">Date</label>
              <input
                id={`${fieldId}-date`}
                type="date"
                value={eventDate}
                onChange={(e) => setEventDate(e.target.value)}
                className="max-w-full min-h-12 px-2 py-1.5 text-base border border-border rounded-lg bg-surface dark:bg-surface-elevated text-foreground"
              />
            </div>
            <div className="space-y-1 max-w-full">
              <label htmlFor={`${fieldId}-type`} className="block text-sm text-text-secondary">Event Type</label>
              <select
                id={`${fieldId}-type`}
                value={eventTypeId}
                aria-describedby={typeDefinition ? `${fieldId}-type-help` : undefined}
                onChange={(e) => {
                  setEventTypeId(e.target.value)
                  // A management type is never shared: untick so the choice is not carried over
                  if (eventTypes.find(t => t.id === e.target.value)?.key_event_kind !== 'observation') setIsShared(false)
                }}
                className="max-w-full min-h-12 px-2 py-1.5 text-base border border-border rounded-lg bg-surface dark:bg-surface-elevated text-foreground"
              >
                <option value="">Select...</option>
                {eventTypes.map(t => (
                  <option key={t.id} value={t.id}>{t.value}</option>
                ))}
              </select>
            </div>
            <div className="space-y-1 max-w-full">
              <label htmlFor={`${fieldId}-notes`} className="block text-sm text-text-secondary">Notes (optional)</label>
              <input
                id={`${fieldId}-notes`}
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Brief note..."
                className="max-w-full min-h-12 px-2 py-1.5 text-base border border-border rounded-lg bg-surface dark:bg-surface-elevated text-foreground"
              />
            </div>
            {/* Full width under the fields, not inside the Event Type wrapper: there a long line would widen the
                field and make the row jump each time the type changes */}
            {typeDefinition && (
              <p id={`${fieldId}-type-help`} className="basis-full text-base text-text-secondary">
                {typeDefinition}
              </p>
            )}
            {/* Opt-in, per event, observation types only: the whole row is the tap area (48px) */}
            {canShare ? (
              <label htmlFor={shareId} className="basis-full flex items-start gap-3 min-h-12 py-2 cursor-pointer">
                <CheckboxInput
                  id={shareId}
                  checked={isShared}
                  onChange={(e) => setIsShared(e.target.checked)}
                  aria-describedby={`${shareId}-help`}
                  className="mt-0.5 shrink-0"
                />
                <span>
                  <span className="block text-base font-medium text-foreground">Share on public research pages</span>
                  <span id={`${shareId}-help`} className="block text-sm text-text-secondary">
                    The event type and date appear on HiveCraic&apos;s public pages for your region, such as on tcbc.ie. Your notes, name and apiary are never shown.
                  </span>
                </span>
              </label>
            ) : (
              <p className="basis-full text-sm text-text-secondary">
                Management events, such as supers on or varroa treatment, stay private.
              </p>
            )}
            <Button
              onClick={handleSave}
              disabled={!eventDate || !eventTypeId || saving}
              className="px-3 py-1.5 text-sm rounded-lg bg-forest-600 text-white hover:bg-forest-700 disabled:opacity-50 transition-colors"
            >
              {saving ? <Loader2 size={14} className="animate-spin" /> : editingId ? 'Update' : 'Save'}
            </Button>
          </div>
        )}

        {/* Event list */}
        {loading ? (
          <div className="flex justify-center py-2">
            <Loader2 size={16} className="animate-spin text-text-tertiary" />
          </div>
        ) : filteredEvents.length === 0 ? (
          <p className="text-sm text-text-tertiary">No events recorded for selected years.</p>
        ) : (
          <div className="space-y-1 max-h-64 overflow-y-auto">
            {filteredEvents.map(evt => (
              <div key={evt.id} className="flex items-center justify-between gap-2 px-2 py-1.5 bg-surface-secondary dark:bg-surface-elevated rounded text-sm">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="text-sm text-text-tertiary tabular-nums shrink-0">
                    {new Date(evt.event_date).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}
                  </span>
                  <span className="font-medium text-foreground truncate">{getEventTypeName(evt)}</span>
                  {evt.is_shared && (
                    <span className="shrink-0 px-1.5 rounded bg-forest-100 text-forest-800 dark:bg-forest-900/40 dark:text-forest-300 text-sm">
                      Shared
                    </span>
                  )}
                  {evt.notes && <span className="text-sm text-text-tertiary truncate">— {evt.notes}</span>}
                </div>
                {/* 48px tap areas with spoken labels (they were about 21px, C7b-05) */}
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleEdit(evt)}
                    className="inline-flex min-h-12 min-w-12 items-center justify-center rounded text-text-tertiary hover:text-forest-600 transition-colors"
                    title="Edit event"
                    aria-label={`Edit ${getEventTypeName(evt)} event`}
                  >
                    <Pencil size={16} />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDelete(
                      evt.id,
                      `${getEventTypeName(evt)} on ${new Date(evt.event_date).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}`
                    )}
                    disabled={deletingId === evt.id}
                    className="inline-flex min-h-12 min-w-12 items-center justify-center rounded text-text-tertiary hover:text-red-600 disabled:opacity-50 transition-colors"
                    title="Delete event"
                    aria-label={`Delete ${getEventTypeName(evt)} event`}
                  >
                    {deletingId === evt.id ? <Loader2 size={16} className="animate-spin" /> : <Trash2 size={16} />}
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    ),
  }
}
