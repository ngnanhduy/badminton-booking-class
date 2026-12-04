import { sql } from 'drizzle-orm'

import { attendance, bookings, weeks } from '../../db/schema.js'
import { weekNotFound } from '../../lib/errors.js'
import { bookedSlotsOf, slotDayIndex, slotTime, type BookingSlots } from '../../lib/slots.js'
import type { AppDeps } from '../../types.js'
import { decryptContact, decryptName } from '../bookings/booking.service.js'
import { currentOf, newestFirst, registrationStatus, type RegistrationStatus } from '../weeks/weeks.service.js'

/**
 * One student across every week still kept (within the retention period). The public list
 * deliberately has no phone/email, notes or ids: only what members need.
 */
export interface MemberView {
  /** Zalo name from the most recent booking. */
  zaloName: string
  /**
   * Phone or email (normalized). Only in the admin list (GET /admin/members, audited);
   * the public list never has it.
   */
  contact?: string
  /** Number of weeks booked. */
  weeks: number
  /** Sessions booked in total (make-up classes included). */
  sessions: number
  /**
   * Their booking in the chosen week, or null if they didn't book it: every class they come
   * to, a make-up class included, and `makeupSlot` saying which of them it is (left out when
   * none). The make-up note, and so which session they missed, is never shown publicly.
   */
  week: { count: number; slots: string[]; makeupSlot?: string } | null
  lastWeekLabel: string
  firstBookedAt: string
  lastBookedAt: string
  /** Sessions marked present / absent by an admin, over all weeks. */
  attended: number
  absent: number
  /**
   * Each session marked absent, newest first. Only with `withAbsences` (admins): the public
   * list has the totals, never which session someone missed.
   */
  absences?: AbsentSession[]
}

/** A session a student was marked absent from. */
export interface AbsentSession {
  weekLabel: string
  /** The booked slot, e.g. "Thứ 2 18h - 20h". */
  slot: string
}

/** A week members can pick on the dashboard (no settings, no personal data). */
export interface MemberWeek {
  weekLabel: string
  startDate: string | null
  status: RegistrationStatus
  /** The week the public pages show (and the dashboard's default). */
  current: boolean
  /** Number of students booked that week. */
  bookings: number
}

export interface MemberList {
  /** The week `members[].week` refers to. */
  weekLabel: string
  /** Every week, newest first. */
  weeks: MemberWeek[]
  /** Sessions of the chosen week marked present / absent, for the whole class. */
  attendance: { present: number; absent: number }
  members: MemberView[]
}

/** A member's chosen week: all its classes, and which one is the make-up class. */
const weekOf = (row: BookingSlots): NonNullable<MemberView['week']> => {
  const slots = bookedSlotsOf(row)
  return {
    count: slots.length,
    slots,
    ...(row.makeupSlot ? { makeupSlot: row.makeupSlot } : {}),
  }
}

export interface ListMembersOptions {
  /** Also decrypt each student's phone/email. Admin use only (the caller audits it). */
  withContact?: boolean
  /** Also list each student's absent sessions (`absences`). Admin use only. */
  withAbsences?: boolean
}

/**
 * Sorts absences newest first: by week (`weekOrder`, newest first), then by day and time
 * within the week, latest first. Labels without a readable day or time come last in their week.
 */
function newestAbsencesFirst(absences: AbsentSession[], weekOrder: Map<string, number>) {
  const key = (a: AbsentSession) => [
    weekOrder.get(a.weekLabel) ?? Number.MAX_SAFE_INTEGER,
    -(slotDayIndex(a.slot) ?? -1),
    -(slotTime(a.slot)?.start ?? -1),
  ]
  return absences.sort((a, b) => {
    const [ka, kb] = [key(a), key(b)]
    return ka[0]! - kb[0]! || ka[1]! - kb[1]! || ka[2]! - kb[2]! || a.slot.localeCompare(b.slot)
  })
}

/**
 * Groups every booking by student (same phone/email, via its blind index). `week` picks the
 * week whose bookings are shown per member (default: the current week).
 *
 * Three queries, run at once: the weeks (which also give the current week), the booking
 * columns the dashboard needs, and attendance totals per booking (counted in SQL).
 */
export async function listMembers(
  deps: AppDeps,
  week?: string,
  { withContact = false, withAbsences = false }: ListMembersOptions = {},
): Promise<MemberList> {
  const { db, keyring } = deps
  const [weekRows, rows, marks] = await Promise.all([
    db
      .select({
        label: weeks.label,
        startDate: weeks.startDate,
        open: weeks.open,
        opensAt: weeks.opensAt,
        closesAt: weeks.closesAt,
      })
      .from(weeks)
      .orderBy(...newestFirst),
    db
      .select({
        id: bookings.id,
        weekLabel: bookings.weekLabel,
        contactHash: bookings.contactHash,
        nameEnc: bookings.nameEnc,
        // The contact ciphertext is only read for the admin list.
        contactEnc: sql<string | null>`${withContact ? bookings.contactEnc : sql`NULL`}`,
        sessionCount: bookings.sessionCount,
        slot1: bookings.slot1,
        slot2: bookings.slot2,
        slot3: bookings.slot3,
        makeupSlot: bookings.makeupSlot,
        createdAt: bookings.createdAt,
        updatedAt: bookings.updatedAt,
      })
      .from(bookings),
    db
      .select({
        bookingId: attendance.bookingId,
        attended: sql<number>`count(*) FILTER (WHERE ${attendance.present})::int`,
        absent: sql<number>`count(*) FILTER (WHERE NOT ${attendance.present})::int`,
        // Which sessions were missed is only read for the admin list.
        absentSlots: sql<string[] | null>`${
          withAbsences
            ? sql`array_agg(${attendance.slot}) FILTER (WHERE NOT ${attendance.present})`
            : sql`NULL`
        }`,
      })
      .from(attendance)
      .groupBy(attendance.bookingId),
  ])

  const current = currentOf(weekRows)
  if (!current) throw new Error('No week found — run migrations')
  const weekLabel = week ?? current.label
  if (!weekRows.some((w) => w.label === weekLabel)) throw weekNotFound()

  const marksByBooking = new Map(
    marks.map((m) => [
      m.bookingId,
      { attended: Number(m.attended), absent: Number(m.absent), absentSlots: m.absentSlots ?? [] },
    ]),
  )
  const weekOrder = new Map(weekRows.map((w, i) => [w.label, i]))
  const weekAttendance = { present: 0, absent: 0 }
  const perWeek = new Map<string, number>()
  const groups = new Map<string, (typeof rows)[number][]>()
  for (const row of rows) {
    perWeek.set(row.weekLabel, (perWeek.get(row.weekLabel) ?? 0) + 1)
    if (row.weekLabel === weekLabel) {
      weekAttendance.present += marksByBooking.get(row.id)?.attended ?? 0
      weekAttendance.absent += marksByBooking.get(row.id)?.absent ?? 0
    }
    const group = groups.get(row.contactHash)
    if (group) group.push(row)
    else groups.set(row.contactHash, [row])
  }

  const weekList = weekRows.map((w) => ({
    weekLabel: w.label,
    startDate: w.startDate,
    status: registrationStatus(w),
    current: w.label === current.label,
    bookings: perWeek.get(w.label) ?? 0,
  }))

  const members = [...groups.values()].map((group): MemberView => {
    group.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
    const latest = group[0]!
    const chosen = group.find((r) => r.weekLabel === weekLabel)
    let attended = 0
    let absent = 0
    const absences: AbsentSession[] = []
    for (const row of group) {
      const tally = marksByBooking.get(row.id)
      attended += tally?.attended ?? 0
      absent += tally?.absent ?? 0
      for (const slot of tally?.absentSlots ?? []) absences.push({ weekLabel: row.weekLabel, slot })
    }
    return {
      // Only the name is decrypted; the contact only for the admin list.
      // Every booking of a group has the same contact (that's how they are grouped).
      zaloName: decryptName(keyring, latest),
      ...(withContact &&
        latest.contactEnc && { contact: decryptContact(keyring, { id: latest.id, contactEnc: latest.contactEnc }) }),
      weeks: group.length,
      sessions: group.reduce((sum, r) => sum + r.sessionCount + (r.makeupSlot ? 1 : 0), 0),
      week: chosen ? weekOf(chosen) : null,
      lastWeekLabel: latest.weekLabel,
      firstBookedAt: group[group.length - 1]!.createdAt.toISOString(),
      lastBookedAt: latest.updatedAt.toISOString(),
      attended,
      absent,
      ...(withAbsences && { absences: newestAbsencesFirst(absences, weekOrder) }),
    }
  })

  members.sort((a, b) => a.zaloName.localeCompare(b.zaloName, 'vi'))
  return { weekLabel, weeks: weekList, attendance: weekAttendance, members }
}

/** A student's absent sessions, with what the members dashboard knows them by. */
export interface MemberAbsences {
  zaloName: string
  firstBookedAt: string
  /** Newest first; never empty. */
  absences: AbsentSession[]
}

/**
 * Every student marked absent at least once, with each session they missed over every week
 * kept. Admin use only (the caller audits it): the public list only has the totals. The
 * members dashboard matches them to its list by name and first booking.
 */
export async function listMemberAbsences(deps: AppDeps): Promise<MemberAbsences[]> {
  const { members } = await listMembers(deps, undefined, { withAbsences: true })
  return members.flatMap(({ zaloName, firstBookedAt, absences }) =>
    absences?.length ? [{ zaloName, firstBookedAt, absences }] : [],
  )
}
