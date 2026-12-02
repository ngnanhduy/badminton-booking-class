<script setup lang="ts">
export interface StatTile {
  key: string
  label: string
  value: string | number
  /** Small line under the value. */
  hint?: string
}

/**
 * A row of three key figures (label, value, optional hint), as a description list.
 * `sm` keeps each value on one line (page headers); `md` shows larger values.
 */
withDefaults(defineProps<{ stats: readonly StatTile[]; size?: 'sm' | 'md' }>(), { size: 'md' })
</script>

<template>
  <dl class="grid grid-cols-3 gap-2 sm:gap-3">
    <div
      v-for="s in stats"
      :key="s.key"
      class="rounded-2xl bg-white/90 py-3 ring-1 ring-zinc-950/[0.06] dark:bg-zinc-900/70 dark:ring-white/10"
      :class="size === 'sm' ? 'px-4' : 'min-w-0 px-3 sm:px-4'"
    >
      <dt class="text-xs text-zinc-500 dark:text-zinc-400">{{ s.label }}</dt>
      <dd
        class="mt-0.5 font-bold tracking-tight tabular-nums"
        :class="size === 'sm' ? 'text-lg whitespace-nowrap' : 'text-2xl'"
      >
        {{ s.value }}
      </dd>
      <dd v-if="s.hint" class="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">{{ s.hint }}</dd>
    </div>
  </dl>
</template>
