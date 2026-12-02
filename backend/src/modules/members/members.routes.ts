import type { FastifyPluginAsync } from 'fastify'

import { RATE_LIMITS } from '../../lib/rate-limits.js'
import { requirePage } from '../pages/pages.service.js'
import { WeekQuery } from '../weeks/weeks.schemas.js'
import { listMembers } from './members.service.js'

/**
 * Public members dashboard: Zalo names, booked slots and attendance. Never includes
 * phone/email or notes. Marking attendance stays admin-only (PUT /admin/attendance), and so
 * does the same list with phone/email (GET /admin/members). Off with the members page.
 * `?week=<label>` picks the week shown per member (default: the current week).
 */
export const membersRoutes: FastifyPluginAsync = async (app) => {
  app.get('/members', { config: RATE_LIMITS.members }, async (request) => {
    await requirePage(request, 'members')
    const { week } = WeekQuery.parse(request.query)
    return listMembers(app.deps, week)
  })
}
