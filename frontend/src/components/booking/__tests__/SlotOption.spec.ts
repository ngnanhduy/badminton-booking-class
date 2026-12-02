import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'

import { setLocale } from '@/i18n'
import { parseSlot } from '@/utils/slots'
import SlotOption from '../SlotOption.vue'

const option = parseSlot('Thứ 2 18h - 20h')

function render(props: Partial<InstanceType<typeof SlotOption>['$props']> = {}) {
  return mount(SlotOption, {
    props: { option, selected: false, count: 3, capacity: 8, ...props },
  })
}

describe('SlotOption', () => {
  it('shows the time and remaining seats', () => {
    const wrapper = render()
    expect(wrapper.text()).toContain('18h – 20h')
    expect(wrapper.text()).toContain('còn 5 chỗ')
  })

  it('emits the slot value when clicked', async () => {
    const wrapper = render()
    await wrapper.get('button').trigger('click')
    expect(wrapper.emitted('select')).toEqual([['Thứ 2 18h - 20h']])
  })

  it('is disabled when the slot is full', async () => {
    const wrapper = render({ count: 8 })
    const button = wrapper.get('button')
    expect(button.attributes('disabled')).toBeDefined()
    expect(wrapper.text()).toContain('Đã đủ người')
  })

  it('is disabled when its day is over', () => {
    const wrapper = render({ past: true })
    expect(wrapper.get('button').attributes('disabled')).toBeDefined()
    expect(wrapper.text()).toContain('Đã qua')
    expect(wrapper.text()).not.toContain('còn 5 chỗ')
  })

  it('is disabled when another session already uses it', () => {
    const wrapper = render({ takenBy: 'Buổi 2' })
    expect(wrapper.get('button').attributes('disabled')).toBeDefined()
    expect(wrapper.text()).toContain('Đã chọn cho Buổi 2')
  })

  it('is disabled when the make-up class already uses it', () => {
    const wrapper = render({ takenBy: 'Buổi bù' })
    expect(wrapper.get('button').attributes('disabled')).toBeDefined()
    expect(wrapper.text()).toContain('Đã chọn cho Buổi bù')
  })

  it('fills a selected make-up option with amber instead of green', () => {
    const normal = render({ selected: true }).get('button').classes()
    expect(normal).toContain('bg-brand-600')
    expect(normal).not.toContain('bg-amber-500')

    const makeup = render({ selected: true, makeup: true }).get('button').classes()
    expect(makeup).toContain('bg-amber-500')
    expect(makeup).not.toContain('bg-brand-600')
  })

  it('is disabled when another session is already on the same day', () => {
    const wrapper = render({ sameDayAs: 'Buổi 1' })
    expect(wrapper.get('button').attributes('disabled')).toBeDefined()
    expect(wrapper.text()).toContain('Trùng ngày với Buổi 1')
  })

  it('shows a short status in the chip and the full one to screen readers', () => {
    const taken = render({ takenBy: 'Buổi 2' })
    expect(taken.get('[aria-hidden="true"]').text()).toBe('Buổi 2')
    expect(taken.get('.sr-only').text()).toBe('Đã chọn cho Buổi 2')

    const sameDay = render({ sameDayAs: 'Buổi 1' })
    expect(sameDay.get('[aria-hidden="true"]').text()).toBe('Trùng ngày')
    expect(sameDay.get('.sr-only').text()).toBe('Trùng ngày với Buổi 1')
  })

  it('is translated to English, with plurals and 24-hour times', async () => {
    await setLocale('en')
    const wrapper = render({ count: 7 })
    expect(wrapper.text()).toContain('18:00 – 20:00')
    expect(wrapper.text()).toContain('1 place left')
    expect(wrapper.text()).not.toContain('Evening')
    expect(render({ count: 3 }).text()).toContain('5 places left')
    expect(render({ takenBy: 'Session 2' }).text()).toContain('Chosen for Session 2')
  })

  it('stays clickable when selected, even if full', () => {
    const wrapper = render({ count: 8, selected: true })
    const button = wrapper.get('button')
    expect(button.attributes('disabled')).toBeUndefined()
    expect(button.attributes('aria-pressed')).toBe('true')
  })
})
