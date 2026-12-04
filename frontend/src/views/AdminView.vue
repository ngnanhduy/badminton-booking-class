<script setup lang="ts">
import { computed, defineAsyncComponent, onMounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import {
  BookOpen,
  CalendarCog,
  ClipboardCheck,
  ClipboardList,
  PanelsTopLeft,
  UsersRound,
} from '@lucide/vue'

import AdminBookings from '@/components/admin/AdminBookings.vue'
import StatTiles from '@/components/ui/StatTiles.vue'
import WeekBadge from '@/components/ui/WeekBadge.vue'
import { useScheduleStore } from '@/stores/schedule'

// The first tab comes with the page; the others are downloaded when opened (the settings tab
// brings the date picker, the largest part of the admin page).
const AdminAttendance = defineAsyncComponent(() => import('@/components/admin/AdminAttendance.vue'))
const AdminLessons = defineAsyncComponent(() => import('@/components/admin/AdminLessons.vue'))
const AdminSettings = defineAsyncComponent(() => import('@/components/admin/AdminSettings.vue'))
const AdminPages = defineAsyncComponent(() => import('@/components/admin/AdminPages.vue'))
const AdminUsers = defineAsyncComponent(() => import('@/components/admin/AdminUsers.vue'))

const { t } = useI18n()
const route = useRoute()
const router = useRouter()
const schedule = useScheduleStore()

onMounted(() => schedule.load({ force: true }))

const TABS = [
  { id: 'dang-ky', labelKey: 'admin.tabBookings', icon: ClipboardList, component: AdminBookings },
  {
    id: 'diem-danh',
    labelKey: 'admin.tabAttendance',
    icon: ClipboardCheck,
    component: AdminAttendance,
  },
  { id: 'bai-hoc', labelKey: 'admin.tabLessons', icon: BookOpen, component: AdminLessons },
  { id: 'cai-dat', labelKey: 'admin.tabSettings', icon: CalendarCog, component: AdminSettings },
  { id: 'trang', labelKey: 'admin.tabPages', icon: PanelsTopLeft, component: AdminPages },
  { id: 'quan-tri-vien', labelKey: 'admin.tabUsers', icon: UsersRound, component: AdminUsers },
] as const

/** Old links: the weeks tab is now part of the class settings tab. */
const RENAMED: Record<string, string> = { 'tuan-hoc': 'cai-dat' }

const active = computed(() => {
  const id = typeof route.query.tab === 'string' ? route.query.tab : ''
  return TABS.find((tab) => tab.id === (RENAMED[id] ?? id)) ?? TABS[0]
})

function select(id: string) {
  router.replace({ query: { ...route.query, tab: id } })
}

const stats = computed(() => {
  const c = schedule.config
  if (!c) return null
  return [
    { key: 'students', label: t('admin.statStudents'), value: c.totalBookings },
    { key: 'seats', label: t('admin.statSeats'), value: schedule.totalSeatsTaken },
    {
      key: 'status',
      label: t('admin.statStatus'),
      value:
        schedule.registration === 'open'
          ? t('admin.statusOpen')
          : schedule.registration === 'upcoming'
            ? t('admin.statusUpcoming')
            : t('admin.statusClosed'),
    },
  ]
})
</script>

<template>
  <div class="mx-auto max-w-6xl px-4 pt-10 pb-20 sm:px-6 sm:pt-14">
    <header
      class="flex animate-fade-in-up flex-col gap-6 lg:flex-row lg:items-end lg:justify-between"
    >
      <div>
        <WeekBadge v-if="schedule.config" :week="schedule.config.weekLabel" />
        <h1
          class="mt-4 text-4xl font-extrabold tracking-tight text-zinc-950 sm:text-5xl dark:text-white"
        >
          {{ t('titles.admin') }}
        </h1>
        <p class="mt-3 max-w-xl leading-relaxed text-zinc-600 dark:text-zinc-400">
          {{ t('admin.intro') }}
        </p>
      </div>
      <StatTiles v-if="stats" :stats="stats" size="sm" />
    </header>

    <div
      class="mt-8 flex gap-1 overflow-x-auto rounded-xl bg-zinc-950/[0.04] p-1 sm:inline-flex dark:bg-white/5"
      role="tablist"
      :aria-label="t('admin.tabsLabel')"
    >
      <button
        v-for="tab in TABS"
        :id="`tab-${tab.id}`"
        :key="tab.id"
        type="button"
        role="tab"
        :aria-selected="active.id === tab.id"
        :aria-controls="`panel-${tab.id}`"
        class="flex h-9 flex-1 items-center justify-center gap-1.5 rounded-lg px-3 text-sm font-medium whitespace-nowrap transition sm:flex-none sm:px-4"
        :class="
          active.id === tab.id
            ? 'bg-white text-zinc-900 shadow-sm dark:bg-zinc-700 dark:text-white'
            : 'text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-white'
        "
        @click="select(tab.id)"
      >
        <component :is="tab.icon" class="hidden size-4 sm:block" aria-hidden="true" />
        {{ t(tab.labelKey) }}
      </button>
    </div>

    <section
      :id="`panel-${active.id}`"
      class="mt-6"
      role="tabpanel"
      :aria-labelledby="`tab-${active.id}`"
    >
      <KeepAlive>
        <component :is="active.component" :key="active.id" />
      </KeepAlive>
    </section>
  </div>
</template>
