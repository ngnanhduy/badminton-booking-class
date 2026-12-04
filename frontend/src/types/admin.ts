import type { RegistrationStatus, ScheduleConfig, SessionCount } from './booking'
import type { AuthUser } from './auth'

/** A decrypted booking, as admins see it. */
export interface AdminBooking {
  id: string
  weekLabel: string
  zaloName: string
  count: SessionCount
  slots: string[]
  /** Make-up class slot, or '' for none. */
  makeupSlot: string
  /** Free-text note about the make-up class. */
  makeup: string
  consentVersion: string
  consentAt: string
  createdAt: string
  updatedAt: string
  /** Phone or email; only present when requested (each request is audited). */
  contact?: string
}

export interface AdminBookingList {
  weekLabel: string
  bookings: AdminBooking[]
}

export interface AdminUser extends AuthUser {
  createdAt: string
  /** null until the first sign-in. */
  lastLoginAt: string | null
}

/** A week's settings, as admins edit them. Every week is kept as history. */
export interface Week {
  id: string
  weekLabel: string
  /** First day of the week, "YYYY-MM-DD" (null for older weeks: read from the label). */
  startDate: string | null
  rules: string[]
  /** Slots offered for session 1, 2 and 3 of a booking. */
  slots1: string[]
  slots2: string[]
  slots3: string[]
  /** Slots offered for a make-up class (empty = none that week). */
  slotsMakeup: string[]
  /** Default places per slot, or null for no limit. */
  capacity: number | null
  /** Places of the slots that have their own limit, by label (others use `capacity`). */
  slotCapacities: Record<string, number>
  /**
   * What each class teaches, by slot label (slots without a lesson are left out). Admins only;
   * missing from servers older than the lessons tab.
   */
  slotLessons?: Record<string, string>
  /** Registration switch. Only one week can be open at a time. */
  open: boolean
  opensAt: string | null
  closesAt: string | null
  status: RegistrationStatus
  createdAt: string
}

/** A week in the admin list: settings plus counts. */
export interface WeekSummary extends Week {
  /** The week the public pages show (the open one, else the latest). */
  current: boolean
  bookings: number
  /** Places taken: sessions plus make-up classes. */
  sessions: number
  present: number
  absent: number
  /** Bookings per slot label (make-up classes included). */
  counts: Record<string, number>
}

/** A slot whose time was edited: its bookings and attendance move to the new label. */
export interface SlotRename {
  from: string
  to: string
}

/** Fields to change on a week (or to set on a new one). */
export type WeekInput = Partial<
  Pick<
    Week,
    | 'weekLabel'
    | 'startDate'
    | 'rules'
    | 'slots1'
    | 'slots2'
    | 'slots3'
    | 'slotsMakeup'
    | 'capacity'
    | 'slotCapacities'
    | 'slotLessons'
    | 'open'
    | 'opensAt'
    | 'closesAt'
  > & {
    /** Update only. */
    slotRenames: SlotRename[]
  }
>

export interface WeekResponse {
  week: Week
  /** The public schedule after the change (it may now show another week). */
  config: ScheduleConfig
}

/** An admin's present/absent mark for one booked session. No entry = not marked yet. */
export interface AttendanceRecord {
  bookingId: string
  slot: string
  present: boolean
  /** Marked by the student with self check-in. */
  self: boolean
  updatedAt: string
}

export interface AttendanceList {
  weekLabel: string
  records: AttendanceRecord[]
}

export interface AttendanceMark {
  bookingId: string
  slot: string
  present: boolean
}

/** A session a student was marked absent from. */
export interface AbsentSession {
  weekLabel: string
  /** The booked slot, e.g. "Thứ 2 18h - 20h". */
  slot: string
}

/**
 * A student's missed sessions over every week kept (admins only: the public members list
 * only has the totals). Matched to the members list by name and first booking.
 */
export interface MemberAbsences {
  zaloName: string
  firstBookedAt: string
  /** Newest first; never empty. */
  absences: AbsentSession[]
}
