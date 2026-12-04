import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia, type Pinia } from 'pinia'
import { createMemoryHistory, createRouter } from 'vue-router'

import { ApiError } from '@/services/errors'
import { useAuthStore } from '@/stores/auth'
import type { MemberAbsences } from '@/types/admin'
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
  absences: vi.fn<() => Promise<{ members: MemberAbsences[] }>>(),
}))

vi.mock('@/services/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/services/api')>()),
  api: { listMembers: server.publicList },
}))
vi.mock('@/services/admin', () => ({
  adminApi: { listMembers: server.adminList, listMemberAbsences: server.absences },
}))

let pinia: Pinia

beforeEach(() => {
  pinia = createPinia()
  setActivePinia(pinia)
  server.publicList.mockReset().mockImplementation(async () => list(false))
  server.adminList.mockReset().mockImplementation(async () => list(true))
  server.absences.mockReset().mockImplementation(async () => ({ members: [] }))
})

function signIn() {
  const auth = useAuthStore()
  auth.user = { id: 'u1', email: 'coach@example.com', name: 'Coach', role: 'admin' }
  auth.loaded = true
  return auth
}

async function mountDashboard(path = '/hoc-vien') {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: '/hoc-vien', name: 'members', component: { render: () => null } }],
  })
  await router.push(path)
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

describe('MembersDashboard absences tab', () => {
  const student = (zaloName: string, attended: number, absent: number) => ({
    ...list(false).members[0]!,
    zaloName,
    attended,
    absent,
  })
  beforeEach(() => {
    server.publicList.mockImplementation(async () => ({
      ...list(false),
      members: [
        student('Minh Anh', 5, 0),
        student('Lan', 3, 2),
        student('Hoa', 1, 4),
        student('Tú', 2, 3),
      ],
    }))
  })

  const absencesTab = (wrapper: Awaited<ReturnType<typeof mountDashboard>>) =>
    wrapper.findAll('[role="tab"]').find((b) => b.text().startsWith('Vắng mặt'))!
  const rows = (wrapper: Awaited<ReturnType<typeof mountDashboard>>) =>
    wrapper.findAll('li').map((li) => ({
      name: li.find('p.font-semibold').text(),
      text: li.text(),
      highlighted: li.classes().includes('bg-rose-50/80'),
    }))

  it('lists absent students, most absences first, highlighting those absent more than 3 times', async () => {
    const wrapper = await mountDashboard()

    // Counted from the week tab too.
    const tab = absencesTab(wrapper)
    expect(tab.attributes('aria-selected')).toBe('false')
    expect(tab.text()).toContain('1 học viên vắng hơn 3 buổi')
    await tab.trigger('click')
    await flushPromises()
    expect(wrapper.vm.$route.query.tab).toBe('vang-mat')
    expect(absencesTab(wrapper).attributes('aria-selected')).toBe('true')

    // Minh Anh never missed a session; 3 absences is not more than 3.
    expect(rows(wrapper)).toEqual([
      expect.objectContaining({ name: 'Hoa', highlighted: true }),
      expect.objectContaining({ name: 'Tú', highlighted: false }),
      expect.objectContaining({ name: 'Lan', highlighted: false }),
    ])
    expect(rows(wrapper)[0]!.text).toMatch(/4 buổi vắng\s+\(vắng hơn 3 buổi\)/)
    expect(rows(wrapper)[1]!.text).not.toContain('vắng hơn')

    // Visitors only get the totals: no admin call, no dates.
    expect(server.absences).not.toHaveBeenCalled()
    expect(wrapper.text()).toContain('không hiện vắng ngày nào')
    // The week's roster is not shown on this tab.
    expect(wrapper.find('[aria-label="Lọc theo ngày tập"]').exists()).toBe(false)

    await wrapper.get('input[type="search"]').setValue('lan')
    expect(rows(wrapper).map((r) => r.name)).toEqual(['Lan'])
  })

  it('says so when nobody was absent', async () => {
    server.publicList.mockImplementation(async () => list(false))
    const wrapper = await mountDashboard('/hoc-vien?tab=vang-mat')

    expect(wrapper.findAll('li')).toHaveLength(0)
    expect(wrapper.text()).toContain('Chưa có ai vắng')
    expect(absencesTab(wrapper).text()).toBe('Vắng mặt')
  })

  it('shows admins the date of each missed session, and forgets them on sign-out', async () => {
    const auth = signIn()
    server.absences.mockImplementation(async () => ({
      members: [
        {
          zaloName: 'Hoa',
          firstBookedAt: '2026-11-16T00:00:00Z',
          absences: [
            { weekLabel: '16/11 - 22/11', slot: 'Thứ 4 18h - 20h' },
            { weekLabel: '16/11 - 22/11', slot: 'Thứ 2 18h - 20h' },
          ],
        },
      ],
    }))
    const wrapper = await mountDashboard('/hoc-vien?tab=vang-mat')

    expect(server.absences).toHaveBeenCalledTimes(1)
    const hoa = wrapper.findAll('li')[0]!
    expect(hoa.text()).toContain('T4 18/11 · 18h')
    expect(hoa.text()).toContain('T2 16/11 · 18h')
    expect(hoa.find('[title="Vắng T4 · 18h – 20h, tuần 16/11 - 22/11"]').text()).toBe(
      'T4 18/11 · 18h',
    )
    expect(wrapper.text()).toContain('Chỉ quản trị viên thấy ngày vắng')

    auth.user = null
    await flushPromises()
    expect(wrapper.text()).not.toContain('T4 18/11')
    expect(wrapper.text()).toContain('4 buổi vắng')
  })

  it('still shows the totals when the dates fail to load', async () => {
    signIn()
    server.absences.mockRejectedValue(
      new ApiError('Vui lòng đăng nhập để tiếp tục.', 401, 'UNAUTHORIZED'),
    )
    const wrapper = await mountDashboard('/hoc-vien?tab=vang-mat')

    expect(wrapper.text()).toContain('Vui lòng đăng nhập để tiếp tục.')
    expect(rows(wrapper).map((r) => r.name)).toEqual(['Hoa', 'Tú', 'Lan'])
  })
})
