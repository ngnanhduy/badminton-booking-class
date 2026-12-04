import { z } from 'zod'

/** `?week=<label>` picks a week (default: the current week). */
export const WeekQuery = z.object({ week: z.string().trim().min(1).max(50).optional() })

/** An ISO date-time with offset ("2026-11-16T13:00:00.000Z"), or null to clear it. */
const IsoDateTime = z.iso
  .datetime({ offset: true })
  .transform((value) => new Date(value))
  .nullable()

const SlotLabel = z.string().trim().min(1).max(100)

/** Highest places a slot can have (mirrors the admin form). */
const MAX_PLACES = 999

/** Longest lesson text for one slot (mirrors the admin form). */
const MAX_LESSON_LENGTH = 300

/** Settings of a week; every field optional (only the given ones change). */
export const WeekFields = z
  .object({
    weekLabel: z.string().trim().min(1).max(50),
    /** First day of the week, "YYYY-MM-DD". */
    startDate: z.iso.date().nullable(),
    rules: z.array(z.string().trim().min(1).max(500)).max(20),
    slots1: z.array(SlotLabel).min(1).max(50),
    slots2: z.array(SlotLabel).min(1).max(50),
    slots3: z.array(SlotLabel).min(1).max(50),
    /** Slots offered for a make-up class; empty = no make-up classes that week. */
    slotsMakeup: z.array(SlotLabel).max(50),
    /** Default places per slot; null = no limit. */
    capacity: z.number().int().positive().max(MAX_PLACES).nullable(),
    /** Places of the slots that have their own limit, by label; other slots use `capacity`. */
    slotCapacities: z
      .record(SlotLabel, z.number().int().positive().max(MAX_PLACES))
      .refine((limits) => Object.keys(limits).length <= 200, 'Quá nhiều ca.'),
    /** What each class teaches, by slot label; empty text = no lesson for that slot. */
    slotLessons: z
      .record(SlotLabel, z.string().trim().max(MAX_LESSON_LENGTH))
      .refine((lessons) => Object.keys(lessons).length <= 200, 'Quá nhiều ca.'),
    open: z.boolean(),
    opensAt: IsoDateTime,
    closesAt: IsoDateTime,
    /** Slots whose time changed: their bookings and attendance move to the new label. */
    slotRenames: z.array(z.object({ from: SlotLabel, to: SlotLabel })).max(50),
  })
  .partial()

export const CreateWeekBody = WeekFields.omit({ slotRenames: true }).required({ weekLabel: true })
