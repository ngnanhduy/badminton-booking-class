import type { FastifyPluginAsync, FastifyRequest } from 'fastify'
import { z } from 'zod'

import { PAGES } from '../../db/schema.js'
import { forbidden } from '../../lib/errors.js'
import { listAttendance, markAttendance } from '../attendance/attendance.service.js'
import { audit, listAuditLogs } from '../audit/audit.service.js'
import { requireAdmin, type AdminActor } from '../auth/auth.guard.js'
import { CreateUserBody } from '../auth/auth.schemas.js'
import { createUser, deleteUser, listUsers, resetPassword } from '../auth/auth.service.js'
import { deleteBookingById, listBookings, purgeExpiredBookings } from '../bookings/booking.service.js'
import { listMemberAbsences, listMembers } from '../members/members.service.js'
import { setPages } from '../pages/pages.service.js'
import { getSchedule } from '../schedule/schedule.service.js'
import { CreateWeekBody, WeekFields, WeekQuery } from '../weeks/weeks.schemas.js'
import { createWeek, getCurrentWeek, listWeeks, toWeekDto, updateWeek } from '../weeks/weeks.service.js'

const BookingsQuery = WeekQuery.extend({ includeContact: z.enum(['true', 'false']).optional() })

const AttendanceBody = z.object({
  marks: z
    .array(
      z.object({
        bookingId: z.uuid(),
        slot: z.string().trim().min(1).max(100),
        present: z.boolean(),
      }),
    )
    .min(1)
    .max(500),
})

/** Public pages to turn on (true) or off (false); pages left out keep their state. */
const PagesBody = z.partialRecord(z.enum(PAGES), z.boolean())

/** The `:id` route parameter, a UUID. */
const idParam = (request: FastifyRequest) => z.uuid().parse((request.params as { id?: unknown }).id)

declare module 'fastify' {
  interface FastifyRequest {
    admin: AdminActor
  }
}

/**
 * Admin API. Allowed for signed-in admins, or with
 * `Authorization: Bearer <ADMIN_TOKEN>` (scripts). Every access to personal data is
 * written to the audit log.
 */
export const adminRoutes: FastifyPluginAsync = async (app) => {
  app.decorateRequest('admin', null as unknown as AdminActor)
  app.addHook('onRequest', async (request, reply) => {
    // Answers hold decrypted personal data: never keep them in browser or proxy caches.
    reply.header('Cache-Control', 'no-store')
    request.admin = await requireAdmin(request)
  })

  const { deps } = app
  const by = (request: FastifyRequest) => ({ actor: 'admin' as const, actorId: request.admin.actorId })
  /** The week asked for in `?week=`, else the week the public pages show. */
  const weekOf = async (week: string | undefined) => week ?? (await getCurrentWeek(deps.db)).label

  /** Decrypted bookings for a week (default: current). Contact only with includeContact=true. */
  app.get('/bookings', async (request) => {
    const query = BookingsQuery.parse(request.query)
    const weekLabel = await weekOf(query.week)
    const withContact = query.includeContact === 'true'
    const list = await listBookings(deps, weekLabel, { withContact })
    await audit(deps.db, {
      ...by(request),
      action: withContact ? 'admin.list_with_contact' : 'admin.list',
      weekLabel,
      detail: { rows: list.length },
    })
    return { weekLabel, bookings: list }
  })

  /**
   * The members dashboard (as GET /members) with each student's phone/email, for admins on
   * the members page. Audited like the bookings list with contacts.
   */
  app.get('/members', async (request) => {
    const { week } = WeekQuery.parse(request.query)
    const list = await listMembers(deps, week, { withContact: true })
    await audit(deps.db, {
      ...by(request),
      action: 'admin.members_with_contact',
      weekLabel: list.weekLabel,
      detail: { rows: list.members.length },
    })
    return list
  })

  /**
   * Each student's missed sessions (week and slot) over every week kept, for the absences
   * tab of the members page: the public list only has the totals. Audited.
   */
  app.get('/members/absences', async (request) => {
    const members = await listMemberAbsences(deps)
    await audit(deps.db, {
      ...by(request),
      action: 'admin.member_absences',
      detail: { rows: members.length },
    })
    return { members }
  })

  app.delete('/bookings/:id', async (request) => {
    const id = idParam(request)
    await deleteBookingById(deps, id, by(request))
    return { deleted: true, config: await getSchedule(deps) }
  })

  /** Present/absent marks for a week's bookings (default: current week). */
  app.get('/attendance', async (request) => {
    const weekLabel = await weekOf(WeekQuery.parse(request.query).week)
    return { weekLabel, records: await listAttendance(deps.db, weekLabel) }
  })

  /** Marks one or more booked sessions as present (true) or absent (false). */
  app.put('/attendance', async (request) => {
    const { marks } = AttendanceBody.parse(request.body)
    return markAttendance(deps, marks, by(request))
  })

  /** Every week (history included), newest first, with its settings and counts. */
  app.get('/weeks', async () => ({ weeks: await listWeeks(deps.db) }))

  /**
   * Creates a week. Slots, rules and places not given are copied from the latest week.
   * With `open: true` it fails (WEEK_ALREADY_OPEN) while another week is open.
   */
  app.post('/weeks', async (request, reply) => {
    const body = CreateWeekBody.parse(request.body)
    const week = await createWeek(deps.db, body, by(request))
    return reply.status(201).send({ week: toWeekDto(week), config: await getSchedule(deps) })
  })

  /** Changes any week's settings, including opening or closing its registration. */
  app.put('/weeks/:id', async (request) => {
    const id = idParam(request)
    const week = await updateWeek(deps.db, id, WeekFields.parse(request.body), by(request))
    return { week: toWeekDto(week), config: await getSchedule(deps) }
  })

  /** Shortcut: changes the settings of the week the public pages show. */
  app.put('/settings', async (request) => {
    const current = await getCurrentWeek(deps.db)
    await updateWeek(deps.db, current.id, WeekFields.parse(request.body), by(request))
    return getSchedule(deps)
  })

  /**
   * Turns public pages (menu tabs) on or off. Returns the public schedule, whose `pages`
   * shows the new state.
   */
  app.put('/pages', async (request) => {
    await setPages(deps.db, PagesBody.parse(request.body), by(request))
    return getSchedule(deps)
  })

  /** Admin accounts. */
  app.get('/users', async (request) => {
    const list = await listUsers(deps)
    await audit(deps.db, { ...by(request), action: 'admin.users_list', detail: { rows: list.length } })
    return { users: list }
  })

  /** Adds an admin. Without a password, a temporary one is generated and returned once. */
  app.post('/users', async (request, reply) => {
    const body = CreateUserBody.parse(request.body)
    const result = await createUser(deps, body, by(request))
    return reply.status(201).send(result)
  })

  /** Replaces a user's password with a temporary one (returned once) and signs them out. */
  app.post('/users/:id/reset-password', async (request) => {
    const id = idParam(request)
    if (request.admin.user?.id === id) {
      throw forbidden('Hãy dùng chức năng đổi mật khẩu cho tài khoản của bạn.', 'USE_CHANGE_PASSWORD')
    }
    return { temporaryPassword: await resetPassword(deps, id, by(request)) }
  })

  app.delete('/users/:id', async (request) => {
    const id = idParam(request)
    await deleteUser(deps, id, by(request))
    return { deleted: true }
  })

  app.get('/audit-logs', async (request) => {
    const { limit } = z
      .object({ limit: z.coerce.number().int().min(1).max(1000).default(100) })
      .parse(request.query)
    return { logs: await listAuditLogs(deps.db, limit) }
  })

  app.post('/retention/purge', async () => ({
    deleted: await purgeExpiredBookings(deps, 'admin'),
  }))
}
