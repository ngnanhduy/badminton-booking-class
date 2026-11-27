import { describe, expect, it } from 'vitest'
import { reactive } from 'vue'
import { mount } from '@vue/test-utils'

import { draftsFromSlots, slotsFromDrafts } from '@/utils/slotEditor'
import TimeInput from '@/components/ui/TimeInput.vue'
import SlotScheduleEditor from '../SlotScheduleEditor.vue'

function render({
  counts = {} as Record<string, number>,
  defaultCapacity = 8 as number | null,
  slotCapacities = {} as Record<string, number>,
} = {}) {
  const MON = ['Thứ 2 18h - 20h']
  const drafts = reactive(
    draftsFromSlots({ slots1: MON, slots2: MON, slots3: MON, slotCapacities }),
  )
  const wrapper = mount(SlotScheduleEditor, {
    props: { modelValue: drafts, counts, issues: {}, defaultCapacity },
  })
  const button = (text: string) => wrapper.findAll('button').find((b) => b.text() === text)!
  /** The quick-add start and end times are the first two time fields. */
  const setTime = async (index: number, value: string) => {
    wrapper.findAllComponents(TimeInput)[index]!.vm.$emit('update:modelValue', value)
    await wrapper.vm.$nextTick()
  }
  return { wrapper, drafts, button, setTime }
}

describe('SlotScheduleEditor', () => {
  it('adds one time to every chosen day', async () => {
    const { wrapper, drafts, button, setTime } = render()
    await setTime(0, '20:00')
    await setTime(1, '22:00')
    await button('T2').trigger('click')
    await button('T4').trigger('click')
    await button('T6').trigger('click')
    expect(button('T4').attributes('aria-pressed')).toBe('true')

    await button('Thêm vào 3 ngày').trigger('click')
    expect(slotsFromDrafts(drafts).slots1).toEqual([
      'Thứ 2 18h - 20h',
      'Thứ 2 20h - 22h',
      'Thứ 4 20h - 22h',
      'Thứ 6 20h - 22h',
    ])
    expect(wrapper.text()).toContain('Đã thêm 3 ca.')
    // Days are cleared for the next batch.
    expect(button('T4').attributes('aria-pressed')).toBe('false')
  })

  it('selects the whole week and keeps slots a day already has', async () => {
    const { wrapper, drafts, button } = render()
    await button('Cả tuần').trigger('click')
    // Session 1 only: turn off sessions 2 and 3 (the first toggles are the quick-add ones).
    await wrapper.get('[aria-label="Buổi 2"]').trigger('click')
    await wrapper.get('[aria-label="Buổi 3"]').trigger('click')
    await button('Thêm vào 7 ngày').trigger('click')
    expect(drafts).toHaveLength(7)
    expect(wrapper.text()).toContain('Đã thêm 6 ca. 1 ngày đã có ca này')
  })

  it('has a make-up toggle next to sessions 1, 2, 3 on each slot', async () => {
    const { wrapper, drafts } = render()
    // The first one belongs to the quick-add form, the second to Monday's slot.
    const toggles = wrapper.findAll('[data-testid="makeup-toggle"]')
    expect(toggles).toHaveLength(2)
    expect(toggles[1]!.text()).toBe('Bù')
    expect(toggles[1]!.attributes('aria-pressed')).toBe('false')
    await toggles[1]!.trigger('click')
    expect(toggles[1]!.attributes('aria-pressed')).toBe('true')
    expect(slotsFromDrafts(drafts).slotsMakeup).toEqual(['Thứ 2 18h - 20h'])
  })

  it("shows the default as each slot's places; a number typed in is the slot's own", async () => {
    const { wrapper, drafts } = render()
    // The first field belongs to the quick-add form, the second to Monday's slot.
    const fields = wrapper.findAll('[data-testid="places-input"]')
    expect(fields).toHaveLength(2)
    const monday = fields[1]!
    expect(monday.attributes('placeholder')).toBe('8')
    expect(monday.attributes('aria-label')).toBe('Sức chứa của ca (mặc định 8)')
    await monday.setValue('1a2')
    expect((monday.element as HTMLInputElement).value).toBe('12')
    expect(slotsFromDrafts(drafts).slotCapacities).toEqual({ 'Thứ 2 18h - 20h': 12 })
    await monday.setValue('')
    expect(slotsFromDrafts(drafts).slotCapacities).toEqual({})
  })

  it('adds slots to several days with the places chosen', async () => {
    const { wrapper, drafts, button } = render()
    await button('T3').trigger('click')
    await wrapper.findAll('[data-testid="places-input"]')[0]!.setValue('4')
    await button('Thêm vào 1 ngày').trigger('click')
    expect(slotsFromDrafts(drafts).slotCapacities).toEqual({ 'Thứ 3 18h - 20h': 4 })
  })

  it('shows places taken out of the limit and warns when bookings are over it', async () => {
    const { wrapper } = render({
      counts: { 'Thứ 2 18h - 20h': 3 },
      slotCapacities: { 'Thứ 2 18h - 20h': 2 },
    })
    expect(wrapper.text()).toContain('3/2 đã đăng ký')
    expect(wrapper.text()).toContain('Đã có 3 học viên đăng ký, nhiều hơn 2 chỗ.')
    await wrapper.findAll('[data-testid="places-input"]')[1]!.setValue('')
    // Back to the default (8).
    expect(wrapper.text()).toContain('3/8 đã đăng ký')
    expect(wrapper.text()).not.toContain('nhiều hơn')
  })

  it('shows no limit when the week has no default', () => {
    const { wrapper } = render({ counts: { 'Thứ 2 18h - 20h': 3 }, defaultCapacity: null })
    expect(wrapper.findAll('[data-testid="places-input"]')[1]!.attributes('placeholder')).toBe('∞')
    expect(wrapper.text()).toContain('3 đã đăng ký')
  })

  it("can't add until a day is chosen and the time is valid", async () => {
    const { wrapper, button, setTime } = render()
    expect(button('Chọn ngày để thêm').attributes('disabled')).toBeDefined()
    await button('T3').trigger('click')
    await setTime(1, '17:00')
    expect(wrapper.text()).toContain('Giờ kết thúc phải sau giờ bắt đầu.')
    expect(button('Thêm vào 1 ngày').attributes('disabled')).toBeDefined()
  })
})
