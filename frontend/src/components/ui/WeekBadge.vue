<script setup lang="ts">
import { useI18n } from 'vue-i18n'

/** "Tuần 16/11 - 22/11" pill shown above page titles. */
defineProps<{ week: string }>()

const { t } = useI18n()
</script>

<template>
  <span
    class="inline-flex items-center rounded-full bg-brand-600/10 px-3 py-1 text-xs font-semibold text-brand-700 ring-1 ring-brand-600/15 dark:bg-brand-400/10 dark:text-brand-300 dark:ring-brand-400/20"
  >
    {{ t('common.week', { week }) }}
  </span>
</template>
