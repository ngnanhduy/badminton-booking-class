import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'

import { keepSlotLessons } from '../src/lib/slots.js'
import { ADMIN_TOKEN, createTestApp } from './helpers.js'

const headers = { authorization: `Bearer ${ADMIN_TOKEN}` }
const MON = 'Thứ 2 18h - 20h'
const TUE = 'Thứ 3 18h - 20h'
const WED = 'Thứ 4 18h - 20h'
const SUN = 'Chủ nhật 10h - 12h'

describe('keepSlotLessons', () => {
  it('keeps the non-empty lessons of the given slots, trimmed', () => {
    expect(keepSlotLessons({ [MON]: '  Cầu thấp tay ', [TUE]: '   ', [WED]: 'Bỏ nhỏ' }, [MON, TUE])).toEqual({
      [MON]: 'Cầu thấp tay',
    })
  })
})

describe('lessons per slot', () => {
  let ctx: Awaited<ReturnType<typeof createTestApp>>
  let weekId: string
  let weekCount = 0

  const put = (payload: Record<string, unknown>) =>
    ctx.app.inject({ method: 'PUT', url: `/api/v1/admin/weeks/${weekId}`, headers, payload })
  const adminWeeks = async () =>
    (await ctx.app.inject({ method: 'GET', url: '/api/v1/admin/weeks', headers })).json().weeks as {
      id: string
      weekLabel: string
      slotLessons: Record<string, string>
    }[]
  const lessons = async () => (await adminWeeks()).find((w) => w.id === weekId)!.slotLessons
  const lists = (slots: string[]) => ({ slots1: slots, slots2: slots, slots3: slots })

  beforeAll(async () => {
    ctx = await createTestApp()
  })
  // A fresh week with three slots plus a make-up class for each test.
  beforeEach(async () => {
    weekCount++
    const res = await ctx.app.inject({
      method: 'POST',
      url: '/api/v1/admin/weeks',
      headers,
      payload: {
        weekLabel: `Tuần ${weekCount}`,
        // Later than the seeded week, so it is the latest week (the template for new weeks).
        startDate: `2031-01-${String(weekCount).padStart(2, '0')}`,
        ...lists([MON, TUE, WED]),
        slotsMakeup: [SUN],
      },
    })
    expect(res.statusCode).toBe(201)
    weekId = res.json().week.id
  })
  afterAll(() => ctx.close())

  it('a new week has no lessons', async () => {
    expect(await lessons()).toEqual({})
  })

  it('saves a lesson per slot, make-up classes included, and drops empty or unknown ones', async () => {
    const res = await put({
      slotLessons: { [MON]: ' Cầu thấp tay ', [TUE]: '', [SUN]: 'Ôn tập', 'Thứ 6 6h - 8h': 'Không có ca này' },
    })
    expect(res.statusCode).toBe(200)
    expect(res.json().week.slotLessons).toEqual({ [MON]: 'Cầu thấp tay', [SUN]: 'Ôn tập' })
    expect(await lessons()).toEqual({ [MON]: 'Cầu thấp tay', [SUN]: 'Ôn tập' })

    // Saving again replaces every lesson: a slot left out loses its lesson.
    await put({ slotLessons: { [TUE]: 'Đập cầu' } })
    expect(await lessons()).toEqual({ [TUE]: 'Đập cầu' })
  })

  it('changing other settings keeps the lessons', async () => {
    await put({ slotLessons: { [MON]: 'Di chuyển' } })
    expect((await put({ capacity: 5, rules: ['Đến đúng giờ.'] })).statusCode).toBe(200)
    expect(await lessons()).toEqual({ [MON]: 'Di chuyển' })
  })

  it("a slot whose time changes keeps its lesson; removed slots' lessons are dropped", async () => {
    await put({ slotLessons: { [MON]: 'Di chuyển', [WED]: 'Bỏ nhỏ' } })
    const LATER = 'Thứ 2 19h - 21h'
    const res = await put({ ...lists([LATER, TUE]), slotRenames: [{ from: MON, to: LATER }] })
    expect(res.statusCode).toBe(200)
    expect(await lessons()).toEqual({ [LATER]: 'Di chuyển' })
  })

  it('swapping two slots swaps their lessons', async () => {
    await put({ slotLessons: { [MON]: 'Di chuyển', [TUE]: 'Đập cầu' } })
    await put({
      slotRenames: [
        { from: MON, to: TUE },
        { from: TUE, to: MON },
      ],
    })
    expect(await lessons()).toEqual({ [MON]: 'Đập cầu', [TUE]: 'Di chuyển' })
  })

  it('a new week does not copy the lessons of the latest week', async () => {
    await put({ slotLessons: { [MON]: 'Di chuyển' } })
    const res = await ctx.app.inject({
      method: 'POST',
      url: '/api/v1/admin/weeks',
      headers,
      payload: { weekLabel: 'Bản sao' },
    })
    expect(res.statusCode).toBe(201)
    expect(res.json().week.slots1).toEqual([MON, TUE, WED])
    expect(res.json().week.slotLessons).toEqual({})
  })

  it('rejects lessons that are too long', async () => {
    const res = await put({ slotLessons: { [MON]: 'x'.repeat(301) } })
    expect(res.statusCode).toBe(400)
    expect(await lessons()).toEqual({})
  })

  it('is not part of the public schedule, and only admins can change it', async () => {
    await put({ slotLessons: { [MON]: 'Di chuyển' } })
    const schedule = (await ctx.app.inject({ method: 'GET', url: '/api/v1/schedule' })).json()
    expect(schedule).not.toHaveProperty('slotLessons')

    const anonymous = await ctx.app.inject({
      method: 'PUT',
      url: `/api/v1/admin/weeks/${weekId}`,
      payload: { slotLessons: { [MON]: 'Khác' } },
    })
    expect(anonymous.statusCode).toBe(401)
    expect(await lessons()).toEqual({ [MON]: 'Di chuyển' })
  })
})
