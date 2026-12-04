<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { RefreshCw, Search, TriangleAlert, UserRoundCheck, UsersRound } from '@lucide/vue'

import MemberRow from '@/components/members/MemberRow.vue'
import BaseAlert from '@/components/ui/BaseAlert.vue'
import BaseCard from '@/components/ui/BaseCard.vue'
import EmptyState from '@/components/ui/EmptyState.vue'
import StatTiles from '@/components/ui/StatTiles.vue'
import { dayName, slotShort, startTime } from '@/i18n/format'
import { adminApi } from '@/services/admin'
import { errorMessage } from '@/services/api'
import { useAuthStore } from '@/stores/auth'
import type { AbsentSession } from '@/types/admin'
import type { Member, MemberWeek } from '@/types/booking'
import {
  ABSENCE_LIMIT,
  formatPercent,
  matchesSearch,
  memberKey,
  oftenAbsent,
} from '@/utils/members'
import { parseSlot } from '@/utils/slots'
import { dayMonth, weekDayDate } from '@/utils/week'

/**
 * The absences tab of the members dashboard: every student marked absent at least once, most
 * absences first, and those absent more than ABSENCE_LIMIT sessions (over every week kept)
 * highlighted. Everyone sees the totals, as on the week tab; signed-in admins also see the
 * date of each missed session, from the admin API (each load is audited).
 */
const props = defineProps<{
  members: Member[]
  /** Every week, for the dates of missed sessions. */
  weeks: MemberWeek[]
  loading: boolean
  /** Why the members couldn't be loaded, or ''. */
  error: string
}>()
const emit = defineEmits<{ refresh: [] }>()

const { t } = useI18n()
const auth = useAuthStore()

const query = ref('')

// ── Missed sessions (admins only) ───────────────────────────────────────────────────────

/** Each student's missed sessions, by member key; null when not loaded (visitors). */
const sessions = ref<Map<string, AbsentSession[]> | null>(null)
const sessionsLoading = ref(false)
const sessionsError = ref('')

let latestRequest = 0
async function loadSessions() {
  const request = ++latestRequest
  sessionsError.value = ''
  if (!auth.isAdmin) {
    sessions.value = null
    sessionsLoading.value = false
    return
  }
  sessionsLoading.value = true
  try {
    const { members } = await adminApi.listMemberAbsences()
    if (request !== latestRequest) return // signed out, or refreshed meanwhile
    sessions.value = new Map(members.map((m) => [memberKey(m), m.absences]))
  } catch (e) {
    if (request !== latestRequest) return
    sessions.value = null
    sessionsError.value = errorMessage(e, t('members.absences.datesFailed'))
  } finally {
    if (request === latestRequest) sessionsLoading.value = false
  }
}
// Loaded when the tab opens for an admin; forgotten as soon as they sign out.
watch(() => auth.isAdmin, loadSessions, { immediate: true })

function refresh() {
  emit('refresh')
  loadSessions()
}

const weekByLabel = computed(() => new Map(props.weeks.map((w) => [w.weekLabel, w])))

interface MissedSession {
  key: string
  /** "T2 17/11 · 18h" ("T2 · 18h" when the week can't be dated). */
  label: string
  /** The whole slot and its week. */
  title: string
}

/** Each student's missed sessions, ready to show, by member key. */
const missedByKey = computed(() => {
  if (!sessions.value) return null
  const now = new Date()
  const toMissed = (absence: AbsentSession): MissedSession => {
    const slot = parseSlot(absence.slot)
    const week = weekByLabel.value.get(absence.weekLabel) ?? {
      weekLabel: absence.weekLabel,
      startDate: null,
    }
    const date = weekDayDate(week, slot.dayIndex, now)
    const day = [dayName(slot, 'short'), date && dayMonth(date)].filter(Boolean).join(' ')
    return {
      key: `${absence.weekLabel}|${absence.slot}`,
      label: `${day} · ${startTime(slot)}`,
      title: t('members.absences.sessionTitle', {
        slot: slotShort(slot),
        week: absence.weekLabel,
      }),
    }
  }
  return new Map([...sessions.value].map(([key, list]) => [key, list.map(toMissed)]))
})

// ── List ────────────────────────────────────────────────────────────────────────────────

const absentMembers = computed(() => props.members.filter((m) => m.absent > 0))

const search = computed(() => query.value.trim().toLocaleLowerCase('vi'))
const searchLabel = computed(() =>
  props.members.some((m) => m.contact) ? t('members.searchWithContact') : t('members.search'),
)

/** Most absences first; the highlighted students come first that way. */
const rows = computed(() =>
  absentMembers.value
    .filter((m) => matchesSearch(m, search.value))
    .sort((a, b) => b.absent - a.absent || a.zaloName.localeCompare(b.zaloName, 'vi'))
    .map((member) => ({
      member,
      key: memberKey(member),
      often: oftenAbsent(member),
      /** Null until loaded, and for visitors (they only see the totals). */
      missed: missedByKey.value?.get(memberKey(member)) ?? (missedByKey.value ? [] : null),
    })),
)

const stats = computed(() => {
  let absent = 0
  let marked = 0
  for (const m of props.members) {
    absent += m.absent
    marked += m.attended + m.absent
  }
  return [
    {
      key: 'absent',
      label: t('members.absences.statAbsent'),
      value: String(absentMembers.value.length),
      hint: t('members.absences.statAbsentHint', { n: props.members.length }),
    },
    {
      key: 'often',
      label: t('members.absences.statOften', { limit: ABSENCE_LIMIT }),
      value: String(props.members.filter(oftenAbsent).length),
      hint: t('members.absences.statOftenHint'),
    },
    {
      key: 'sessions',
      label: t('members.absences.statSessions'),
      value: String(absent),
      hint: marked
        ? t('members.absences.statSessionsHint', { rate: formatPercent(absent / marked) })
        : t('members.notMarked'),
    },
  ]
})

const empty = computed(() => {
  if (!props.members.length) {
    return { icon: UsersRound, title: t('members.empty'), description: t('members.emptyHint') }
  }
  if (!absentMembers.value.length) {
    return {
      icon: UserRoundCheck,
      title: t('members.absences.none'),
      description: t('members.absences.noneHint'),
    }
  }
  return {
    icon: UsersRound,
    title: t('adminBookings.noResults'),
    description: t('adminBookings.noResultsHint'),
  }
})

/** Columns of the header and of every MemberRow from lg: name, missed sessions, attendance. */
const gridStyle = { '--member-cols': 'minmax(0,15rem) minmax(0,1fr) minmax(9rem,auto)' }

const refreshButton =
  'grid size-10 shrink-0 place-items-center rounded-xl bg-white text-zinc-600 ring-1 ring-zinc-950/10 transition hover:text-zinc-900 hover:ring-zinc-950/20 disabled:pointer-events-none disabled:opacity-40 dark:bg-zinc-950/40 dark:text-zinc-300 dark:ring-white/10 dark:hover:text-white dark:hover:ring-white/20'
</script>

<template>
  <div class="space-y-4">
    <StatTiles :stats="stats" />

    <BaseCard :padded="false" solid>
      <div class="space-y-3 p-4 sm:p-5">
        <div class="flex gap-2">
          <div class="relative min-w-0 flex-1">
            <Search
              class="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-zinc-400"
              aria-hidden="true"
            />
            <input
              v-model="query"
              type="search"
              :placeholder="searchLabel"
              :aria-label="searchLabel"
              class="block h-10 w-full rounded-xl bg-white pr-3 pl-9 text-sm ring-1 ring-zinc-950/10 outline-none placeholder:text-zinc-400 focus:ring-2 focus:ring-brand-500 dark:bg-zinc-950/40 dark:ring-white/10"
            />
          </div>
          <button
            type="button"
            :class="refreshButton"
            :disabled="loading || sessionsLoading"
            :aria-label="t('common.refresh')"
            :title="t('common.refresh')"
            @click="refresh"
          >
            <RefreshCw
              class="size-4"
              :class="(loading || sessionsLoading) && 'animate-spin'"
              aria-hidden="true"
            />
          </button>
        </div>
        <p class="flex items-start gap-2 text-xs text-zinc-500 dark:text-zinc-400">
          <span class="mt-0.5 size-2.5 shrink-0 rounded-sm bg-rose-500" aria-hidden="true" />
          <span>
            {{ t('members.absences.legend', { limit: ABSENCE_LIMIT }) }}
            {{
              auth.isAdmin ? t('members.absences.datesAdmin') : t('members.absences.datesPublic')
            }}
          </span>
        </p>
      </div>

      <BaseAlert v-if="error" tone="danger" class="mx-4 mb-4 sm:mx-5">{{ error }}</BaseAlert>
      <BaseAlert v-if="sessionsError" tone="warning" class="mx-4 mb-4 sm:mx-5">
        {{ sessionsError }}
      </BaseAlert>

      <div
        v-if="loading && !members.length"
        class="space-y-2 border-t border-zinc-950/5 p-4 dark:border-white/[0.07]"
        aria-busy="true"
      >
        <div
          v-for="n in 5"
          :key="n"
          class="h-14 animate-pulse rounded-xl bg-zinc-100 dark:bg-white/5"
        />
      </div>

      <EmptyState
        v-else-if="!rows.length"
        class="border-t border-zinc-950/5 dark:border-white/[0.07]"
        :icon="empty.icon"
        :title="empty.title"
        :description="empty.description"
      />

      <div
        v-else
        class="transition-opacity"
        :class="loading && 'opacity-60'"
        :style="gridStyle"
        :aria-busy="loading || undefined"
      >
        <!-- Column header (lg and up): name, missed sessions, attendance. -->
        <div
          class="hidden border-t border-zinc-950/5 px-5 py-2.5 text-[0.6875rem] font-semibold tracking-wider text-zinc-500 uppercase lg:grid lg:grid-cols-(--member-cols) lg:gap-x-4 dark:border-white/[0.07] dark:text-zinc-400"
          aria-hidden="true"
        >
          <span>{{ t('common.zaloName') }}</span>
          <span>{{ t('members.absences.colAbsences') }}</span>
          <span>{{ t('members.colAttendance') }}</span>
        </div>

        <ul
          class="divide-y divide-zinc-950/5 border-t border-zinc-950/5 dark:divide-white/[0.07] dark:border-white/[0.07]"
        >
          <MemberRow v-for="row in rows" :key="row.key" :member="row.member" :highlight="row.often">
            <div class="flex flex-wrap items-center gap-1.5">
              <span
                class="inline-flex h-6 items-center gap-1 rounded-full px-2 text-xs font-semibold whitespace-nowrap tabular-nums ring-1"
                :class="
                  row.often
                    ? 'bg-rose-500/15 text-rose-800 ring-rose-600/25 dark:bg-rose-400/15 dark:text-rose-200 dark:ring-rose-400/25'
                    : 'bg-zinc-950/[0.04] text-zinc-700 ring-zinc-950/10 dark:bg-white/[0.06] dark:text-zinc-200 dark:ring-white/10'
                "
              >
                <TriangleAlert v-if="row.often" class="size-3.5" aria-hidden="true" />
                {{ t('members.absences.count', { n: row.member.absent }, row.member.absent) }}
                <span v-if="row.often" class="sr-only">
                  ({{ t('members.absences.often', { limit: ABSENCE_LIMIT }) }})
                </span>
              </span>
              <template v-if="row.missed?.length">
                <span class="sr-only">{{ t('members.absences.datesLabel') }}:</span>
                <span
                  v-for="session in row.missed"
                  :key="session.key"
                  class="inline-flex h-6 items-center rounded-md bg-zinc-950/[0.04] px-1.5 text-[0.6875rem] whitespace-nowrap text-zinc-700 tabular-nums dark:bg-white/[0.06] dark:text-zinc-300"
                  :title="session.title"
                >
                  {{ session.label }}
                </span>
              </template>
              <span
                v-else-if="sessionsLoading && !row.missed"
                class="h-6 w-28 animate-pulse rounded-md bg-zinc-100 dark:bg-white/5"
                aria-hidden="true"
              />
            </div>
          </MemberRow>
        </ul>
      </div>
    </BaseCard>
  </div>
</template>
