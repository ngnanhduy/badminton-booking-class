import { and, eq, ne, type SQLWrapper } from 'drizzle-orm'

import type { Reader } from '../../db/client.js'
import { bookings } from '../../db/schema.js'
import { countPlaces } from '../../lib/slots.js'
import type { AppDeps } from '../../types.js'
import { getPages, type PageFlags } from '../pages/pages.service.js'
import { currentWeekLabel, getCurrentWeek, toWeekSettings, type WeekSettings } from '../weeks/weeks.service.js'

export interface ScheduleDto extends WeekSettings {
  /** Places taken per slot label (make-up classes included). */
  counts: Record<string, number>
  totalBookings: number
  /** Self check-in opens this many minutes before a class starts. */
  checkInEarlyMinutes: number
  /** Which public pages (menu tabs) are turned on. */
  pages: PageFlags
  privacy: {
    policyVersion: string
    retentionDays: number
    controllerName: string
    controllerContact: string
  }
}

/**
 * Places taken per slot in a week (make-up classes take a place too), optionally ignoring one
 * booking (the one being updated). `week` is a label, or a subquery such as currentWeekLabel().
 */
export async function countSlots(db: Reader, week: string | SQLWrapper, excludeId?: string) {
  const inWeek = eq(bookings.weekLabel, week)
  const rows = await db
    .select({
      slot1: bookings.slot1,
      slot2: bookings.slot2,
      slot3: bookings.slot3,
      makeupSlot: bookings.makeupSlot,
    })
    .from(bookings)
    .where(excludeId ? and(inWeek, ne(bookings.id, excludeId)) : inWeek)

  const counts: Record<string, number> = {}
  for (const row of rows) countPlaces(counts, row)
  return { counts, total: rows.length }
}

/**
 * The week the public pages show (the open one, else the latest), with slot counts. The
 * three queries run at once: the counts filter on the current week in SQL.
 */
export async function getSchedule({ db, config }: Pick<AppDeps, 'db' | 'config'>): Promise<ScheduleDto> {
  const [week, pages, { counts, total }] = await Promise.all([
    getCurrentWeek(db),
    getPages(db),
    countSlots(db, currentWeekLabel(db)),
  ])
  return {
    ...toWeekSettings(week),
    counts,
    totalBookings: total,
    checkInEarlyMinutes: config.CHECKIN_EARLY_MINUTES,
    pages,
    privacy: {
      policyVersion: config.PRIVACY_POLICY_VERSION,
      retentionDays: config.RETENTION_DAYS,
      controllerName: config.CONTROLLER_NAME,
      controllerContact: config.CONTROLLER_CONTACT,
    },
  }
}
