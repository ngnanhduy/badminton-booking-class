import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia, type Pinia } from 'pinia'
import { createMemoryHistory, createRouter } from 'vue-router'

import { ApiError } from '@/services/errors'
import { useAuthStore } from '@/stores/auth'
import type { MemberList } from '@/types/booking'
import MembersDashboard from '../MembersDashboard.vue'

const PHONE = '0912345678'

/** The members list, with the phone number only when the admin endpoint answers. */
const list = (withContact: boolean): MemberList => ({
  weekLabel: '16/11 - 22/11',
  weeks: [
    {
      weekLabel: '16/11 - 22/11',
      startDate: '2026-11-16',
      status: 'open',
      current: true,
      bookings: 1,
    },
  ],
  attendance: { present: 0, absent: 0 },
  members: [
    {
      zaloName: 'Minh Anh',
      ...(withContact && { contact: PHONE }),
      weeks: 1,
      sessions: 1,
      week: { count: 1, slots: ['Thứ 2 18h - 20h'] },
      lastWeekLabel: '16/11 - 22/11',
      firstBookedAt: '2026-11-16T00:00:00Z',
      lastBookedAt: '2026-11-16T00:00:00Z',
      attended: 0,
      absent: 0,
    },
  ],
})

const server = vi.hoisted(() => ({
  publicList: vi.fn<(week?: string) => Promise<MemberList>>(),
  adminList: vi.fn<(week?: string) => Promise<MemberList>>(),
}))

vi.mock('@/services/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/services/api')>()),
  api: { listMembers: server.publicList },
}))
vi.mock('@/services/admin', () => ({ adminApi: { listMembers: server.adminList } }))

let pinia: Pinia

beforeEach(() => {
  pinia = createPinia()
  setActivePinia(pinia)
  server.publicList.mockReset().mockImplementation(async () => list(false))
  server.adminList.mockReset().mockImplementation(async () => list(true))
})

function signIn() {
  const auth = useAuthStore()
  auth.user = { id: 'u1', email: 'coach@example.com', name: 'Coach', role: 'admin' }
  auth.loaded = true
  return auth
}

async function mountDashboard() {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: '/hoc-vien', name: 'members', component: { render: () => null } }],
  })
  await router.push('/hoc-vien')
  await router.isReady()
  const wrapper = mount(MembersDashboard, { global: { plugins: [router, pinia] } })
  await flushPromises()
  return wrapper
}

const contactsButton = (wrapper: Awaited<ReturnType<typeof mountDashboard>>) =>
  wrapper.findAll('button').find((b) => /SĐT \/ email/.test(b.text()))

describe('MembersDashboard week roster', () => {
  const member = (zaloName: string, slots: string[]) => ({
    ...list(false).members[0]!,
    zaloName,
    week: { count: slots.length, slots },
  })

  it('lists each student once with their whole week, and filters by day', async () => {
    server.publicList.mockImplementation(async () => ({
      ...list(false),
      members: [
        member('Minh Anh', ['Thứ 4 18h - 20h', 'Thứ 2 18h - 20h']),
        member('Lan', ['Thứ 4 18h - 20h']),
      ],
    }))
    const wrapper = await mountDashboard()

    const rows = () => wrapper.findAll('li').map((li) => li.text())
    expect(rows()).toHaveLength(2)
    expect(wrapper.text().match(/Minh Anh/g)).toHaveLength(1)
    expect(wrapper.text()).toContain('Đã đăng ký: T2 · 18h – 20h, T4 · 18h – 20h')

    const chip = wrapper.findAll('[role="group"] button').find((b) => b.text().startsWith('T2'))!
    await chip.trigger('click')
    expect(chip.attributes('aria-pressed')).toBe('true')
    expect(rows()).toHaveLength(1)
    expect(rows()[0]).toContain('Minh Anh')
    // Nobody has a make-up class: no legend.
    expect(wrapper.find('ul[aria-label="Chú thích"]').exists()).toBe(false)
  })

  it('filters by time, on any day or with a day for one class', async () => {
    server.publicList.mockImplementation(async () => ({
      ...list(false),
      members: [
        member('Minh Anh', ['Thứ 2 18h - 20h', 'Thứ 4 20h - 22h']),
        member('Lan', ['Thứ 4 18h - 20h']),
        member('Hoa', ['Thứ 2 20h - 22h']),
        member('Tú', ['Thứ 6 8h - 10h']),
        { ...member('Bình', []), week: null },
      ],
    }))
    const wrapper = await mountDashboard()

    const names = () => wrapper.findAll('li').map((li) => li.find('p.font-semibold').text())
    const group = (label: string) => wrapper.get(`[role="group"][aria-label="${label}"]`)
    const chip = (label: string, text: string) =>
      group(label)
        .findAll('button')
        .find((b) => b.text().startsWith(text))!
    const byDay = (text: string) => chip('Lọc theo ngày tập', text)
    const byTime = (text: string) => chip('Lọc theo giờ tập', text)
    const timeChips = () =>
      group('Lọc theo giờ tập')
        .findAll('button')
        .map((b) => b.text())

    // Earliest first, each with the students coming at that time on any day.
    expect(timeChips()).toEqual(['Mọi giờ', '8h – 10h1', '18h – 20h2', '20h – 22h2'])

    await byTime('18h').trigger('click')
    expect(names()).toEqual(['Lan', 'Minh Anh'])
    // Days count the students coming at that time; those who didn't book are left out.
    expect(byDay('T2').text()).toMatch(/1$/)
    expect(byDay('T4').text()).toMatch(/1$/)
    expect(byDay('T6').text()).toMatch(/0$/)
    expect(wrapper.text()).not.toContain('Bình')

    // With a day: only that day's times, and one class.
    await byDay('T2').trigger('click')
    expect(names()).toEqual(['Minh Anh'])
    expect(timeChips()).toEqual(['Mọi giờ', '18h – 20h1', '20h – 22h1'])
    await byTime('20h').trigger('click')
    expect(names()).toEqual(['Hoa'])

    // A day without the chosen time: back to any time, not a filter by a hidden chip.
    await byDay('T6').trigger('click')
    expect(timeChips()).toEqual(['Mọi giờ', '8h – 10h1'])
    expect(byTime('Mọi giờ').attributes('aria-pressed')).toBe('true')
    expect(names()).toEqual(['Tú'])

    // "Didn't book" has no time: it clears the time, and back to any time shows everyone.
    await byTime('8h').trigger('click')
    await byDay('Chưa đăng ký').trigger('click')
    expect(byTime('Mọi giờ').attributes('aria-pressed')).toBe('true')
    expect(timeChips()).toHaveLength(4)
    expect(names()).toEqual(['Bình'])
    await byDay('Tất cả').trigger('click')
    expect(names()).toHaveLength(5)
  })

  it('has no time filter when the week has a single time', async () => {
    const wrapper = await mountDashboard()
    expect(wrapper.find('[aria-label="Lọc theo giờ tập"]').exists()).toBe(false)
  })

  it('shows a make-up class in amber, apart from regular classes, with a legend', async () => {
    const slots = ['Thứ 2 18h - 20h', 'Thứ 4 18h - 20h']
    server.publicList.mockImplementation(async () => ({
      ...list(false),
      members: [
        {
          ...member('Minh Anh', slots),
          week: { count: 2, slots, makeupSlot: 'Thứ 4 18h - 20h' },
        },
      ],
    }))
    const wrapper = await mountDashboard()

    const regular = wrapper.get('[title="T2 · 18h – 20h"]').classes()
    expect(regular).toContain('bg-brand-500/15')
    expect(regular).not.toContain('bg-amber-500/15')
    const makeup = wrapper.get('[title="T4 · 18h – 20h (Buổi bù)"]').classes()
    expect(makeup).toContain('bg-amber-500/15')
    expect(makeup).not.toContain('bg-brand-500/15')

    expect(wrapper.text()).toContain('Đã đăng ký: T2 · 18h – 20h, T4 · 18h – 20h (Buổi bù)')
    expect(wrapper.get('ul[aria-label="Chú thích"]').text()).toMatch(/Buổi học thường.*Buổi bù/)
  })
})

describe('MembersDashboard phone / email (admins only)', () => {
  it('has no button for visitors, who only get the public list', async () => {
    const wrapper = await mountDashboard()

    expect(wrapper.text()).toContain('Minh Anh')
    expect(contactsButton(wrapper)).toBeUndefined()
    expect(server.adminList).not.toHaveBeenCalled()
    expect(wrapper.text()).not.toContain(PHONE)
  })

  it('shows them to an admin from the admin API, and forgets them when hidden', async () => {
    signIn()
    const wrapper = await mountDashboard()
    expect(wrapper.text()).not.toContain(PHONE)

    const button = contactsButton(wrapper)!
    expect(button.text()).toBe('Hiện SĐT / email')
    expect(button.attributes('aria-pressed')).toBe('false')
    await button.trigger('click')
    await flushPromises()

    expect(server.adminList).toHaveBeenCalledWith(undefined)
    expect(wrapper.text()).toContain(PHONE)
    expect(contactsButton(wrapper)!.text()).toBe('Ẩn SĐT / email')
    expect(contactsButton(wrapper)!.attributes('aria-pressed')).toBe('true')

    // Search finds them by phone number too, typed with spaces.
    await wrapper.get('input[type="search"]').setValue('0912 345')
    expect(wrapper.text()).toContain('Minh Anh')
    await wrapper.get('input[type="search"]').setValue('')

    // Hidden at once, before the public list comes back.
    server.publicList.mockImplementation(() => new Promise(() => {}))
    await contactsButton(wrapper)!.trigger('click')
    expect(wrapper.text()).not.toContain(PHONE)
    expect(wrapper.text()).toContain('Minh Anh')
  })

  it('hides them when the admin signs out', async () => {
    const auth = signIn()
    const wrapper = await mountDashboard()
    await contactsButton(wrapper)!.trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain(PHONE)

    auth.user = null
    await flushPromises()
    expect(wrapper.text()).not.toContain(PHONE)
    expect(contactsButton(wrapper)).toBeUndefined()
  })

  it('goes back to the public list when the admin API refuses (e.g. session expired)', async () => {
    signIn()
    server.adminList.mockRejectedValue(
      new ApiError('Vui lòng đăng nhập để tiếp tục.', 401, 'UNAUTHORIZED'),
    )
    const wrapper = await mountDashboard()
    await contactsButton(wrapper)!.trigger('click')
    await flushPromises()

    expect(wrapper.text()).not.toContain(PHONE)
    expect(wrapper.text()).toContain('Vui lòng đăng nhập để tiếp tục.')
    expect(contactsButton(wrapper)!.text()).toBe('Hiện SĐT / email')
  })
})
