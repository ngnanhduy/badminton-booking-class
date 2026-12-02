<script setup lang="ts" generic="T extends string | number">
import type { Component } from 'vue'
import { useI18n } from 'vue-i18n'

/** A chip of the row: its label, plus an optional date, student count and "today" dot. */
export interface FilterChip<V> {
  value: V
  label: string
  date?: string
  count?: number | null
  today?: boolean
}

/**
 * One row of toggle chips on the members dashboard (days, times). One chip is picked at a time;
 * the row scrolls sideways on phones.
 */
const model = defineModel<T>({ required: true })
defineProps<{
  chips: FilterChip<T>[]
  /** Accessible name of the group. */
  label: string
  /** Shown before the chips, to tell the rows apart. */
  icon?: Component
}>()

const { t } = useI18n()
</script>

<template>
  <div
    role="group"
    :aria-label="label"
    class="-mx-4 flex items-center gap-1.5 overflow-x-auto px-4 pb-0.5 sm:-mx-5 sm:px-5"
  >
    <component
      :is="icon"
      v-if="icon"
      class="mr-0.5 size-4 shrink-0 text-zinc-400"
      aria-hidden="true"
    />
    <button
      v-for="chip in chips"
      :key="chip.value"
      type="button"
      :aria-pressed="model === chip.value"
      class="flex h-8 shrink-0 items-center gap-1.5 rounded-full px-3 text-[0.8125rem] font-medium whitespace-nowrap ring-1 transition"
      :class="
        model === chip.value
          ? 'bg-zinc-900 text-white ring-zinc-900 dark:bg-white dark:text-zinc-900 dark:ring-white'
          : 'bg-white text-zinc-700 ring-zinc-950/10 hover:ring-zinc-950/25 dark:bg-zinc-950/40 dark:text-zinc-200 dark:ring-white/10 dark:hover:ring-white/25'
      "
      @click="model = chip.value"
    >
      <span
        v-if="chip.today"
        class="size-1.5 rounded-full bg-brand-500"
        :title="t('members.today')"
      />
      <span class="font-semibold">{{ chip.label }}</span>
      <span v-if="chip.date" class="tabular-nums opacity-70">{{ chip.date }}</span>
      <span
        v-if="chip.count != null"
        class="rounded-full px-1.5 text-[0.6875rem] font-semibold tabular-nums"
        :class="
          model === chip.value
            ? 'bg-white/20 dark:bg-zinc-900/15'
            : 'bg-zinc-950/[0.06] dark:bg-white/10'
        "
      >
        {{ chip.count }}
      </span>
    </button>
  </div>
</template>
