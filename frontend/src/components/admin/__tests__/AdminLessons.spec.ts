import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia } from 'pinia'
import { defineComponent, h } from 'vue'
import { createMemoryHistory, createRouter } from 'vue-router'

import { useAdminWeeks } from '@/composables/useAdminWeeks'
import { createDemoConfig } from '@/services/mockApi'
import type { WeekInput, WeekResponse, WeekSummary } from '@/types/admin'
import AdminLessons from '../AdminLessons.vue'

const MON_EARLY = 'Thứ 2 18h - 20h'
const MON_LATE = 'Thứ 2 20h - 22h'
const WED = 'Thứ 4 18h - 20h'
const SUN = 'Chủ nhật 10h - 12h'

const week = (overrides: Partial<WeekSummary> = {}): WeekSummary => ({
  id: 'w1',
  weekLabel: '16/11 - 22/11',
  startDate: '2026-11-16',
  rules: [],
  slots1: [WED, MON_EARLY],
  slots2: [MON_LATE],
  slots3: [MON_EARLY],
  // A slot offered only for make-up classes gets a lesson too.
  slotsMakeup: [SUN],
  capacity: 8,
  slotCapacities: {},
  slotLessons: { [MON_LATE]: 'Cầu thấp tay' },
  open: true,
  opensAt: null,
  closesAt: null,
  status: 'open',
  createdAt: '2026-11-10T00:00:00.000Z',
  current: true,
  bookings: 2,
  sessions: 2,
  present: 0,
  absent: 0,
  counts: { [MON_EARLY]: 2 },
  ...overrides,
})

const server = vi.hoisted(() => ({
  listWeeks: vi.fn<() => Promise<{ weeks: WeekSummary[] }>>(),
  updateWeek: vi.fn<(id: string, changes: WeekInput) => Promise<WeekResponse>>(),
}))
vi.mock('@/services/admin', () => ({
  adminApi: { listWeeks: server.listWeeks, updateWeek: server.updateWeek },
}))

beforeEach(() => {
  server.listWeeks.mockReset().mockResolvedValue({ weeks: [week()] })
  server.updateWeek.mockReset()
})

/** Mounts the tab with an empty week list, so every test loads its own weeks. */
async function mountLessons() {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: '/', component: { render: () => null } }],
  })
  await router.push('/')
  await router.isReady()
  const Host = defineComponent({
    setup() {
      useAdminWeeks().weeks.value = []
      return () => h(AdminLessons)
    },
  })
  const wrapper = mount(Host, { global: { plugins: [router, createPinia()] } })
  await flushPromises()
  return wrapper
}

type Wrapper = Awaited<ReturnType<typeof mountLessons>>
const rows = (wrapper: Wrapper) => wrapper.findAll('[data-testid=lesson-row]')
const inputOf = (wrapper: Wrapper, index: number) =>
  rows(wrapper)[index]!.get<HTMLInputElement>('input')

describe('AdminLessons', () => {
  it('lists every slot of the week day by day, with the saved lessons filled in', async () => {
    const wrapper = await mountLessons()

    const days = wrapper.findAll('[data-testid=lesson-day] h4').map((d) => d.text())
    expect(days).toEqual(['Thứ 2 · 16/11', 'Thứ 4 · 18/11', 'Chủ nhật · 22/11'])
    const labelParts = (row: ReturnType<typeof rows>[number]) =>
      row.findAll('label span').map((s) => s.text())
    expect(rows(wrapper).map(labelParts)).toEqual([
      ['18h – 20h', '2 học viên'],
      ['20h – 22h', 'Chưa có học viên'],
      ['18h – 20h', 'Chưa có học viên'],
      ['10h – 12h', 'Chưa có học viên'],
    ])
    expect(rows(wrapper).map((r) => r.get<HTMLInputElement>('input').element.value)).toEqual([
      '',
      'Cầu thấp tay',
      '',
      '',
    ])
    expect(wrapper.get('[data-testid=lessons-progress]').text()).toBe('1/4 ca đã có bài học')
    expect(wrapper.find('[data-testid=unsaved]').exists()).toBe(false)
  })

  it('saves the lessons typed, trimmed, without the empty ones', async () => {
    const lessons = { [MON_EARLY]: 'Di chuyển chân', [SUN]: 'Ôn tập' }
    server.updateWeek.mockResolvedValue({
      week: week({ slotLessons: lessons }),
      config: createDemoConfig(),
    })
    const wrapper = await mountLessons()

    await inputOf(wrapper, 0).setValue('  Di chuyển chân  ')
    await inputOf(wrapper, 1).setValue('')
    await inputOf(wrapper, 3).setValue('Ôn tập')
    expect(wrapper.find('[data-testid=unsaved]').exists()).toBe(true)
    expect(wrapper.get('[data-testid=lessons-progress]').text()).toBe('2/4 ca đã có bài học')

    await wrapper.get('form').trigger('submit')
    await flushPromises()

    expect(server.updateWeek).toHaveBeenCalledWith('w1', { slotLessons: lessons })
    expect(wrapper.text()).toContain('Đã lưu bài học.')
    expect(wrapper.find('[data-testid=unsaved]').exists()).toBe(false)
    expect(inputOf(wrapper, 0).element.value).toBe('Di chuyển chân')
  })

  it('keeps what was typed when saving fails', async () => {
    server.updateWeek.mockRejectedValue(new Error('Máy chủ lỗi'))
    const wrapper = await mountLessons()

    await inputOf(wrapper, 2).setValue('Đập cầu')
    await wrapper.get('form').trigger('submit')
    await flushPromises()

    expect(wrapper.text()).toContain('Máy chủ lỗi')
    expect(wrapper.text()).not.toContain('Đã lưu bài học.')
    expect(inputOf(wrapper, 2).element.value).toBe('Đập cầu')
    expect(wrapper.get('[data-testid=lessons-progress]').text()).toBe('2/4 ca đã có bài học')
  })
})
