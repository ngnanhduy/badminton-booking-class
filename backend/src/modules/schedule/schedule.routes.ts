import type { FastifyPluginAsync } from 'fastify'

import { getCurrentWeek } from '../weeks/weeks.service.js'
import { getSchedule } from './schedule.service.js'

export const scheduleRoutes: FastifyPluginAsync = async (app) => {
  /** Current week: settings, per-slot counts (no personal data) and privacy info. */
  app.get('/schedule', async () => getSchedule(app.deps))

  /** The database answers and has a week (one query, as hosts call it every few seconds). */
  app.get('/health', async () => {
    await getCurrentWeek(app.deps.db)
    return { status: 'ok' }
  })
}
