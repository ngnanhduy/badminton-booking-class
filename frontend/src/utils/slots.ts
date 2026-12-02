import type { DayGroup, DayPeriod, ScheduleConfig, Slot } from '@/types/booking'

const DAY_PATTERN = /^(?:thứ\s*([2-7])|(chủ\s*nhật|cn))\s+(.+)$/iu
const TIME_PATTERN = /(\d{1,2})\s*(?:[h:]\s*(\d{2})?)?\s*[-–—]\s*(\d{1,2})\s*(?:[h:]\s*(\d{2})?)?/iu

/**
 * 18 → "18h", 18.5 → "18h30". Used for `slot.time`, a stable key; display text comes from
 * `timeRange()` in i18n/format.ts, which follows the current language.
 */
export function formatHour(hour: number): string {
  const h = Math.floor(hour)
  const m = Math.round((hour - h) * 60)
  return m ? `${h}h${String(m).padStart(2, '0')}` : `${h}h`
}

function toHour(hours: string, minutes?: string): number {
  return Number(hours) + (minutes ? Number(minutes) / 60 : 0)
}

export function periodOf(startHour: number): DayPeriod {
  if (startHour < 12) return 'morning'
  if (startHour < 17) return 'afternoon'
  return 'evening'
}

/** Parsed labels by label. A week has a few dozen, which the views parse over and over. */
const parsedSlots = new Map<string, Slot>()
/** Bound for the cache (admins typing free-text labels create new ones). */
const MAX_PARSED_SLOTS = 500

/**
 * Parses a slot label such as "Thứ 2 18h - 20h" or "Chủ nhật 10h - 12h" (labels are written
 * in Vietnamese by the admin). Unknown formats are kept intact (day "Khác", index 7) so admins
 * can use free text. Translate for display with dayName()/timeRange() from i18n/format.ts.
 *
 * Results are cached and frozen: the same label always gives the same (read-only) object.
 */
export function parseSlot(label: string): Slot {
  let slot = parsedSlots.get(label)
  if (!slot) {
    slot = Object.freeze(parseSlotLabel(label))
    if (parsedSlots.size >= MAX_PARSED_SLOTS) parsedSlots.clear()
    parsedSlots.set(label, slot)
  }
  return slot
}

function parseSlotLabel(label: string): Slot {
  const value = label.trim()
  const dayMatch = value.match(DAY_PATTERN)

  let day = 'Khác'
  let dayShort = '•'
  let dayIndex = 7
  let rawTime = value

  if (dayMatch) {
    const [, weekday, sunday, rest = ''] = dayMatch
    rawTime = rest.trim()
    if (weekday) {
      day = `Thứ ${weekday}`
      dayShort = `T${weekday}`
      dayIndex = Number(weekday) - 2
    } else if (sunday) {
      day = 'Chủ nhật'
      dayShort = 'CN'
      dayIndex = 6
    }
  }

  const timeMatch = rawTime.match(TIME_PATTERN)
  if (!timeMatch) {
    return { value, day, dayShort, dayIndex, time: rawTime, start: null, end: null, period: null }
  }

  const [, sh = '0', sm, eh = '0', em] = timeMatch
  const start = toHour(sh, sm)
  const end = toHour(eh, em)

  return {
    value,
    day,
    dayShort,
    dayIndex,
    time: `${formatHour(start)} – ${formatHour(end)}`,
    start,
    end,
    period: periodOf(start),
  }
}

/** Groups slot labels by weekday (Mon → Sun), each day sorted by start time. */
export function groupByDay(labels: readonly string[]): DayGroup[] {
  const groups = new Map<string, DayGroup>()

  for (const label of labels) {
    if (!label.trim()) continue
    const slot = parseSlot(label)
    let group = groups.get(slot.day)
    if (!group) {
      group = { day: slot.day, dayShort: slot.dayShort, dayIndex: slot.dayIndex, slots: [] }
      groups.set(slot.day, group)
    }
    if (!group.slots.some((s) => s.value === slot.value)) group.slots.push(slot)
  }

  return [...groups.values()]
    .sort((a, b) => a.dayIndex - b.dayIndex)
    .map((g) => ({ ...g, slots: g.slots.sort((a, b) => (a.start ?? 99) - (b.start ?? 99)) }))
}

/** Unique, chronologically sorted slots across several label lists. */
export function mergeSlots(...lists: readonly (readonly string[])[]): Slot[] {
  return groupByDay(lists.flat()).flatMap((g) => g.slots)
}

/** Slot labels offered for each session of a booking: [session 1, session 2, session 3]. */
export function sessionSlots(
  config: Pick<ScheduleConfig, 'slots1' | 'slots2' | 'slots3'> | null | undefined,
): [string[], string[], string[]] {
  if (!config) return [[], [], []]
  // Older servers have one list for sessions 2 and 3.
  return [config.slots1, config.slots2, config.slots3 ?? config.slots2]
}

type Limits = Pick<ScheduleConfig, 'capacity' | 'slotCapacities'>

/** Max students in a slot: its own limit, else the week's default (null = no limit). */
export function slotCapacity(config: Limits | null | undefined, slot: string): number | null {
  if (!config) return null
  const own = config.slotCapacities?.[slot]
  return own && own > 0 ? own : config.capacity
}

/** The range of places over `slots`: fewest and most of the limited ones, and how many are unlimited. */
export function capacityRange(config: Limits | null | undefined, slots: readonly string[]) {
  let min = Infinity
  let max = 0
  let unlimited = 0
  for (const slot of slots) {
    const n = slotCapacity(config, slot)
    if (n === null) unlimited++
    else {
      min = Math.min(min, n)
      max = Math.max(max, n)
    }
  }
  /** null when no slot has a limit. */
  return max ? { min, max, unlimited } : null
}

/** Slot labels offered for a make-up class (older servers have none). */
export function makeupSlots(
  config: Pick<ScheduleConfig, 'slotsMakeup'> | null | undefined,
): string[] {
  return config?.slotsMakeup ?? []
}
