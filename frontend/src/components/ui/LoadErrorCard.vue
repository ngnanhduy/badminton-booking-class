<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { RefreshCw, WifiOff } from '@lucide/vue'

import BaseButton from './BaseButton.vue'
import BaseCard from './BaseCard.vue'
import EmptyState from './EmptyState.vue'

/** The schedule couldn't be loaded: the reason and a retry button. */
defineProps<{ title: string; description?: string }>()
defineEmits<{ retry: [] }>()

const { t } = useI18n()
</script>

<template>
  <BaseCard>
    <EmptyState :icon="WifiOff" tone="danger" :title="title" :description="description">
      <BaseButton :icon="RefreshCw" @click="$emit('retry')">
        {{ t('common.retry') }}
      </BaseButton>
    </EmptyState>
  </BaseCard>
</template>
