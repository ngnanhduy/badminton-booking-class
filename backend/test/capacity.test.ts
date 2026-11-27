import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'

import { slotCapacity } from '../src/lib/slots.js'
import { ADMIN_TOKEN, createTestApp, validBooking } from './helpers.js'

const headers = { authorization: `Bearer ${ADMIN_TOKEN}` }
const MON = 'Thứ 2 18h - 20h'
const TUE = 'Thứ 3 18h - 20h'
const WED = 'Thứ 4 18h - 20h'

describe('slotCapacity', () => {
  it("uses a slot's own limit, else the week's default", () => {
    const week = { capacity: 8, slotCapacities: { [MON]: 3 } }
    expect(slotCapacity(week, MON)).toBe(3)
    expect(slotCapacity(week, WED)).toBe(8)
    expect(slotCapacity({ capacity: null, slotCapacities: { [MON]: 3 } }, WED)).toBeNull()
  })
})

describe('places per slot', () => {
  let ctx: Awaited<ReturnType<typeof createTestApp>>
  let weekId: string
  let student = 0

  const put = (payload: Record<string, unknown>) =>
    ctx.app.inject({ method: 'PUT', url: `/api/v1/admin/weeks/${weekId}`, headers, payload })
  const adminWeek = async () =>
    (await ctx.app.inject({ method: 'GET', url: '/api/v1/admin/weeks', headers }))
      .json()
      .weeks.find((w: { id: string }) => w.id === weekId)
  const schedule = async () => (await ctx.app.inject({ method: 'GET', url: '/api/v1/schedule' })).json()
  /** A booking by a new student each time. */
  const book = (slot: string) => {
    student++
    return ctx.app.inject({
      method: 'POST',
      url: '/api/v1/bookings',
      payload: validBooking({ zaloName: `Học viên ${student}`, contact: `hv${student}@example.com`, slots: [slot] }),
    })
  }

  beforeAll(async () => {
    ctx = await createTestApp()
  })
  // A fresh week (empty slots) for each test.
  beforeEach(async () => {
    const weeks = (await ctx.app.inject({ method: 'GET', url: '/api/v1/admin/weeks', headers })).json().weeks
    for (const w of weeks) {
      if (w.open) await ctx.app.inject({ method: 'PUT', url: `/api/v1/admin/weeks/${w.id}`, headers, payload: { open: false } })
    }
    const res = await ctx.app.inject({
      method: 'POST',
      url: '/api/v1/admin/weeks',
      headers,
      payload: {
        weekLabel: `Tuần ${weeks.length + 1}`,
        // Later than the seeded week, so it is the latest week (the template for new weeks).
        startDate: `2031-01-${String(weeks.length + 1).padStart(2, '0')}`,
        open: true,
        slots1: [MON, TUE, WED],
        slots2: [MON, TUE, WED],
        slots3: [MON, TUE, WED],
        slotsMakeup: [],
        capacity: 8,
        slotCapacities: {},
      },
    })
    expect(res.statusCode).toBe(201)
    weekId = res.json().week.id
  })
  afterAll(() => ctx.close())

  it("a slot's own limit replaces the default, lower or higher", async () => {
    const res = await put({ capacity: 1, slotCapacities: { [MON]: 2 } })
    expect(res.statusCode).toBe(200)
    expect(res.json().week).toMatchObject({ capacity: 1, slotCapacities: { [MON]: 2 } })
    expect(res.json().config).toMatchObject({ capacity: 1, slotCapacities: { [MON]: 2 } })

    expect((await book(MON)).statusCode).toBe(201)
    expect((await book(MON)).statusCode).toBe(201)
    const third = await book(MON)
    expect(third.statusCode).toBe(409)
    expect(third.json().error).toMatchObject({ code: 'SLOT_FULL', params: { slot: MON } })

    // Other slots use the default (1).
    expect((await book(WED)).statusCode).toBe(201)
    expect((await book(WED)).json().error.code).toBe('SLOT_FULL')
  })

  it('limits only the slots that have their own limit when there is no default', async () => {
    await put({ capacity: null, slotCapacities: { [MON]: 1 } })
    expect((await book(MON)).statusCode).toBe(201)
    expect((await book(MON)).json().error.code).toBe('SLOT_FULL')
    for (let i = 0; i < 3; i++) expect((await book(WED)).statusCode).toBe(201)
  })

  it('a student keeps their place after the limit is lowered below the bookings', async () => {
    await book(MON)
    const first = student
    await book(MON)
    await put({ slotCapacities: { [MON]: 1 } })
    // The first student saves their booking again: MON is kept, not booked again.
    const again = await ctx.app.inject({
      method: 'POST',
      url: '/api/v1/bookings',
      payload: validBooking({ zaloName: `Học viên ${first}`, contact: `hv${first}@example.com`, slots: [MON] }),
    })
    expect(again.statusCode).toBe(200)
    expect((await book(MON)).json().error.code).toBe('SLOT_FULL')
  })

  it("a slot whose time changes keeps its own limit; removed slots' limits are dropped", async () => {
    await put({ slotCapacities: { [MON]: 3, [WED]: 5 } })
    const LATER = 'Thứ 2 19h - 21h'
    const swap = (list: string[]) => list.map((s) => (s === MON ? LATER : s)).filter((s) => s !== WED)
    const res = await put({
      slots1: swap([MON, TUE, WED]),
      slots2: swap([MON, TUE, WED]),
      slots3: swap([MON, TUE, WED]),
      slotRenames: [{ from: MON, to: LATER }],
    })
    expect(res.statusCode).toBe(200)
    expect((await adminWeek()).slotCapacities).toEqual({ [LATER]: 3 })
  })

  it('swapping two slots swaps their limits', async () => {
    await put({ slotCapacities: { [MON]: 3, [TUE]: 5 } })
    const res = await put({
      slotRenames: [
        { from: MON, to: TUE },
        { from: TUE, to: MON },
      ],
    })
    expect(res.statusCode).toBe(200)
    expect((await adminWeek()).slotCapacities).toEqual({ [MON]: 5, [TUE]: 3 })
  })

  it('limits sent with renamed slots use the new labels; unknown labels are dropped', async () => {
    const LATER = 'Thứ 2 19h - 21h'
    const lists = [LATER, TUE, WED]
    const res = await put({
      slots1: lists,
      slots2: lists,
      slots3: lists,
      slotCapacities: { [LATER]: 4, 'Thứ 6 6h - 8h': 9 },
      slotRenames: [{ from: MON, to: LATER }],
    })
    expect(res.statusCode).toBe(200)
    expect((await schedule()).slotCapacities).toEqual({ [LATER]: 4 })
  })

  it('a new week copies the places of the latest week', async () => {
    await put({ capacity: 6, slotCapacities: { [TUE]: 10 } })
    const copy = await ctx.app.inject({ method: 'POST', url: '/api/v1/admin/weeks', headers, payload: { weekLabel: 'Bản sao' } })
    expect(copy.json().week).toMatchObject({ capacity: 6, slotCapacities: { [TUE]: 10 } })
    // Given slots: only their limits are copied.
    const fewer = await ctx.app.inject({
      method: 'POST',
      url: '/api/v1/admin/weeks',
      headers,
      payload: { weekLabel: 'Ít ca', slots1: [MON], slots2: [MON], slots3: [MON], slotsMakeup: [] },
    })
    expect(fewer.json().week.slotCapacities).toEqual({})
  })

  it('rejects places that are not whole numbers from 1 to 999', async () => {
    for (const places of [0, -1, 1.5, 1000]) {
      const res = await put({ slotCapacities: { [MON]: places } })
      expect(res.statusCode, String(places)).toBe(400)
    }
    expect((await put({ capacity: 1000 })).statusCode).toBe(400)
    expect((await adminWeek()).slotCapacities).toEqual({})
  })
})
