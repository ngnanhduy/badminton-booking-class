<script setup lang="ts">
import { useI18n } from 'vue-i18n'

export interface LegendItem {
  label: string
  /** Background class of the swatch, e.g. "bg-brand-400". */
  swatch: string
}

/** What the colours of a schedule or list mean: a small swatch and a label per colour. */
defineProps<{ items: readonly LegendItem[] }>()

const { t } = useI18n()
</script>

<template>
  <ul class="flex flex-wrap gap-x-4" :aria-label="t('common.legend')">
    <li v-for="item in items" :key="item.label" class="flex items-center gap-1.5">
      <span class="size-2.5 rounded-sm" :class="item.swatch" aria-hidden="true" />
      {{ item.label }}
    </li>
  </ul>
</template>
