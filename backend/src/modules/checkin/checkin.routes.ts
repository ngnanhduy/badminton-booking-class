import type { FastifyPluginAsync } from 'fastify'

import { RATE_LIMITS } from '../../lib/rate-limits.js'
import { ContactBody } from '../bookings/booking.schemas.js'
import { requirePage } from '../pages/pages.service.js'
import { selfCheckIn } from './checkin.service.js'

export const checkinRoutes: FastifyPluginAsync = async (app) => {
  /**
   * Self check-in with phone/email for a session booked today (POST so the contact never
   * appears in URLs/logs). Same strict limit as the other endpoints that take a contact.
   */
  app.post('/checkin', { config: RATE_LIMITS.contact }, async (request) => {
    await requirePage(request, 'checkin')
    const { contact } = ContactBody.parse(request.body)
    return selfCheckIn(app.deps, contact)
  })
}
