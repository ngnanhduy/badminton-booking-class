<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { UsersRound } from '@lucide/vue'

import { MAX_PLACES } from '@/utils/slotEditor'

/**
 * Places in a slot. Empty = the week's default, shown greyed out as the placeholder; a
 * number typed in is the slot's own limit and stands out.
 */
const model = defineModel<string>({ required: true })
const props = defineProps<{
  /** The week's default places per slot (null = no limit). */
  defaultCapacity: number | null
  invalid?: boolean
  disabled?: boolean
}>()

const { t } = useI18n()

const custom = computed(() => model.value.trim() !== '')
const label = computed(() =>
  props.defaultCapacity === null
    ? t('slotEditor.placesLabelUnlimited')
    : t('slotEditor.placesLabel', { n: props.defaultCapacity }),
)

/** Digits only, at most as long as MAX_PLACES. */
function onInput(event: Event) {
  const input = event.target as HTMLInputElement
  const digits = input.value.replace(/\D/g, '').slice(0, String(MAX_PLACES).length)
  if (digits !== input.value) input.value = digits
  model.value = digits
}
</script>

<template>
  <div class="relative w-[4.5rem] shrink-0">
    <UsersRound
      class="pointer-events-none absolute top-1/2 left-2 size-3.5 -translate-y-1/2"
      :class="
        custom && !invalid
          ? 'text-brand-600 dark:text-brand-300'
          : 'text-zinc-400 dark:text-zinc-500'
      "
      aria-hidden="true"
    />
    <input
      :value="model"
      type="text"
      inputmode="numeric"
      autocomplete="off"
      :placeholder="defaultCapacity === null ? '∞' : String(defaultCapacity)"
      :disabled="disabled"
      :aria-label="label"
      :aria-invalid="invalid || undefined"
      :title="label"
      class="block h-8.5 w-full rounded-lg pr-2 pl-7 text-sm tabular-nums ring-1 transition outline-none placeholder:font-normal placeholder:text-zinc-400 focus:ring-2 disabled:opacity-60 dark:placeholder:text-zinc-500"
      :class="
        invalid
          ? 'bg-white ring-rose-500 focus:ring-rose-500 dark:bg-zinc-950/40 dark:ring-rose-400'
          : custom
            ? 'bg-brand-50 font-semibold text-brand-800 ring-brand-500/40 focus:ring-brand-500 dark:bg-brand-400/10 dark:text-brand-100 dark:ring-brand-400/40 dark:focus:ring-brand-400'
            : 'bg-white text-zinc-900 ring-zinc-950/10 focus:ring-brand-500 dark:bg-zinc-950/40 dark:text-white dark:ring-white/10 dark:focus:ring-brand-400'
      "
      data-testid="places-input"
      @input="onInput"
    />
  </div>
</template>
