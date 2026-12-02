import type { FastifyPluginAsync } from 'fastify'

import { RATE_LIMITS } from '../../lib/rate-limits.js'
import { requirePage } from '../pages/pages.service.js'
import { getSchedule } from '../schedule/schedule.service.js'
import { ContactBody, SubmitBookingBody } from './booking.schemas.js'
import { bookingHistory, deleteBookingByContact, lookupBooking, submitBooking } from './booking.service.js'

/**
 * Each endpoint works while a page that uses it is on: bookings are made (and changed) on the
 * booking page, and looked up from it or from the edit page.
 */
export const bookingRoutes: FastifyPluginAsync = async (app) => {
  /** Create or update this week's booking. */
  app.post('/bookings', { config: RATE_LIMITS.booking }, async (request, reply) => {
    await requirePage(request, 'booking')
    const input = SubmitBookingBody.parse(request.body)
    const result = await submitBooking(app.deps, input)
    const config = await getSchedule(app.deps)
    return reply.status(result.updated ? 200 : 201).send({ updated: result.updated, config })
  })

  /** Look up this week's booking by phone/email (POST so the contact never appears in URLs/logs). */
  app.post('/bookings/lookup', { config: RATE_LIMITS.contact }, async (request) => {
    await requirePage(request, 'booking', 'edit')
    const { contact } = ContactBody.parse(request.body)
    return { booking: await lookupBooking(app.deps, contact) }
  })

  /**
   * Schedules booked in earlier weeks, for the booking form to suggest, and whether this week
   * is already booked. Called as the student types their contact, so it gets a little more
   * room than lookup/delete.
   */
  app.post('/bookings/history', { config: RATE_LIMITS.booking }, async (request) => {
    await requirePage(request, 'booking')
    const { contact } = ContactBody.parse(request.body)
    return bookingHistory(app.deps, contact)
  })

  /**
   * Delete this week's booking and its personal data. Works even with the edit page off: a
   * student's right to erasure doesn't depend on which pages are shown.
   */
  app.post('/bookings/delete', { config: RATE_LIMITS.contact }, async (request) => {
    const { contact } = ContactBody.parse(request.body)
    await deleteBookingByContact(app.deps, contact)
    return { deleted: true, config: await getSchedule(app.deps) }
  })
}
