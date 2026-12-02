/**
 * Per-route rate limits (per client IP), on top of the global limit set in app.ts. Pass one as
 * the route's `config`.
 */
export const RATE_LIMITS = {
  /** Endpoints that take a phone/email (lookup, delete, check-in): slows down guessing. */
  contact: { rateLimit: { max: 10, timeWindow: '10 minutes' } },
  /**
   * Submitting a booking, and the booking history the form asks for as the student types
   * their contact: a little more room than `contact`.
   */
  booking: { rateLimit: { max: 20, timeWindow: '10 minutes' } },
  /** Password sign-in and change (accounts also lock after repeated failures). */
  login: { rateLimit: { max: 10, timeWindow: '15 minutes' } },
  /** The public members dashboard. */
  members: { rateLimit: { max: 30, timeWindow: '1 minute' } },
}
