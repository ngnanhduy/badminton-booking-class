<script setup lang="ts">
import { computed, onActivated, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { BookOpen, Save } from '@lucide/vue'

import WeekPicker from '@/components/admin/WeekPicker.vue'
import BaseAlert from '@/components/ui/BaseAlert.vue'
import BaseButton from '@/components/ui/BaseButton.vue'
import BaseCard from '@/components/ui/BaseCard.vue'
import EmptyState from '@/components/ui/EmptyState.vue'
import { useAdminWeeks } from '@/composables/useAdminWeeks'
import { dayName, timeRange } from '@/i18n/format'
import { adminApi } from '@/services/admin'
import { errorMessage } from '@/services/api'
import type { Week } from '@/types/admin'
import type { DayGroup } from '@/types/booking'
import { allLabels } from '@/utils/slotEditor'
import { groupByDay } from '@/utils/slots'
import { dayMonth, weekDayDate } from '@/utils/week'

/**
 * What each class of the chosen week teaches: one text field per slot (make-up classes
 * included), listed day by day. Saved together with "Save lessons".
 */
const { t } = useI18n()
const { load, selected, replaceWeek } = useAdminWeeks()

onMounted(() => load())
// Back on this tab: refresh the counts (unsaved edits are kept).
onActivated(() => load({ force: true }))

/** Longest lesson for one slot (the server checks the same). */
const MAX_LESSON_LENGTH = 300

/** Lessons as typed, by slot label. */
const drafts = ref<Record<string, string>>({})
/** Lessons as last loaded or saved, to tell whether anything changed. */
const loaded = ref<Record<string, string>>({})
const saving = ref(false)
const error = ref('')
const saved = ref(false)

/** The week's slots (every list, make-up classes included), Mon → Sun. */
const groups = computed<DayGroup[]>(() =>
  selected.value ? groupByDay([...allLabels(selected.value)]) : [],
)
const labels = computed(() => groups.value.flatMap((g) => g.slots.map((s) => s.value)))
/** Input ids by label (labels have spaces and accents). */
const inputIds = computed(() => new Map(labels.value.map((label, i) => [label, `lesson-${i}`])))

const textOf = (lessons: Record<string, string>, label: string) => lessons[label]?.trim() ?? ''

/** The lessons to save: one per slot that has text. */
const lessons = computed(() => {
  const kept: Record<string, string> = {}
  for (const label of labels.value) {
    const text = textOf(drafts.value, label)
    if (text) kept[label] = text
  }
  return kept
})
const filled = computed(() => Object.keys(lessons.value).length)

const dirty = computed(() => {
  const keys = new Set([...Object.keys(drafts.value), ...Object.keys(loaded.value)])
  return [...keys].some((k) => textOf(drafts.value, k) !== textOf(loaded.value, k))
})

function fill(week: Pick<Week, 'slotLessons'>) {
  loaded.value = { ...week.slotLessons }
  drafts.value = { ...week.slotLessons }
}

// Fill when another week is chosen. Refreshes of the same week (new counts, slots edited on
// the settings tab) refill only when nothing was typed, so unsaved edits are kept.
watch(
  selected,
  (week, old) => {
    if (!week) return
    if (week.id !== old?.id) {
      error.value = ''
      saved.value = false
      fill(week)
    } else if (!dirty.value) {
      fill(week)
    }
  },
  { immediate: true },
)

/** "Thứ 2 · 17/11" (no date when the week can't be dated, or for free-text slots). */
function dayHeading(group: DayGroup) {
  const week = selected.value
  const date = week ? weekDayDate(week, group.dayIndex) : null
  return date ? `${dayName(group)} · ${dayMonth(date)}` : dayName(group)
}

function studentsIn(label: string) {
  const n = selected.value?.counts[label] ?? 0
  return n ? t('adminLessons.students', { n }, n) : t('adminLessons.noStudents')
}

async function save() {
  const week = selected.value
  if (!week) return
  error.value = ''
  saved.value = false
  saving.value = true
  try {
    const { week: updated } = await adminApi.updateWeek(week.id, { slotLessons: lessons.value })
    fill(updated)
    replaceWeek(updated)
    saved.value = true
  } catch (e) {
    error.value = errorMessage(e, t('adminLessons.saveFailed'))
  } finally {
    saving.value = false
  }
}

const inputClass =
  'block h-10 w-full rounded-xl bg-white px-3.5 text-sm text-zinc-900 ring-1 ring-zinc-950/10 outline-none placeholder:text-zinc-400 focus:ring-2 focus:ring-brand-500 dark:bg-zinc-950/40 dark:text-white dark:ring-white/10 dark:focus:ring-brand-400'
</script>

<template>
  <div class="space-y-4">
    <div class="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
      <WeekPicker class="sm:w-96" />
      <p class="text-xs text-zinc-500 dark:text-zinc-400">{{ t('adminLessons.perWeekHint') }}</p>
    </div>

    <form v-if="selected" class="space-y-4" novalidate @submit.prevent="save">
      <BaseCard class="space-y-5" solid>
        <div class="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div class="flex gap-3">
            <span
              class="grid size-9 shrink-0 place-items-center rounded-lg bg-brand-600/10 text-brand-700 dark:bg-brand-400/10 dark:text-brand-300"
              aria-hidden="true"
            >
              <BookOpen class="size-4.5" />
            </span>
            <div>
              <h3 class="text-base font-semibold tracking-tight">
                {{ t('adminLessons.title') }}
              </h3>
              <p class="mt-0.5 max-w-lg text-xs text-zinc-600 dark:text-zinc-400">
                {{ t('adminLessons.intro') }}
              </p>
            </div>
          </div>
          <span
            v-if="labels.length"
            class="self-start rounded-full bg-zinc-50 px-2.5 py-1 text-xs font-medium whitespace-nowrap text-zinc-700 tabular-nums ring-1 ring-zinc-950/10 dark:bg-white/5 dark:text-zinc-300 dark:ring-white/10"
            data-testid="lessons-progress"
          >
            {{ t('adminLessons.progress', { filled, n: labels.length }) }}
          </span>
        </div>

        <EmptyState
          v-if="!groups.length"
          :icon="BookOpen"
          :title="t('adminLessons.empty')"
          :description="t('adminLessons.emptyHint')"
        />

        <section
          v-for="(group, g) in groups"
          :key="group.day"
          :aria-labelledby="`lesson-day-${g}`"
          data-testid="lesson-day"
        >
          <h4
            :id="`lesson-day-${g}`"
            class="text-xs font-semibold tracking-wide text-zinc-500 uppercase dark:text-zinc-400"
          >
            {{ dayHeading(group) }}
          </h4>
          <ul
            class="mt-2 divide-y divide-zinc-950/5 overflow-hidden rounded-xl bg-zinc-50 ring-1 ring-zinc-950/5 dark:divide-white/[0.07] dark:bg-white/[0.03] dark:ring-white/[0.07]"
          >
            <li
              v-for="slot in group.slots"
              :key="slot.value"
              class="flex flex-col gap-2 p-3 sm:flex-row sm:items-center sm:gap-4"
              data-testid="lesson-row"
            >
              <label :for="inputIds.get(slot.value)" class="shrink-0 sm:w-36">
                <span
                  class="block text-sm font-semibold text-zinc-900 tabular-nums dark:text-white"
                >
                  {{ timeRange(slot) }}
                </span>
                <span class="block text-xs text-zinc-500 dark:text-zinc-400">
                  {{ studentsIn(slot.value) }}
                </span>
              </label>
              <input
                :id="inputIds.get(slot.value)"
                v-model="drafts[slot.value]"
                type="text"
                autocomplete="off"
                :maxlength="MAX_LESSON_LENGTH"
                :placeholder="t('adminLessons.placeholder')"
                :class="inputClass"
              />
            </li>
          </ul>
        </section>
      </BaseCard>

      <div
        class="sticky bottom-3 z-10 flex flex-col gap-3 rounded-2xl bg-white/85 p-3 ring-1 ring-zinc-950/[0.06] backdrop-blur sm:flex-row sm:items-center dark:bg-zinc-900/85 dark:ring-white/10"
      >
        <BaseButton type="submit" :icon="Save" :loading="saving" :disabled="!labels.length">
          {{ t('adminLessons.save') }}
        </BaseButton>
        <BaseAlert v-if="error" tone="danger" class="flex-1">{{ error }}</BaseAlert>
        <BaseAlert v-else-if="saved && !dirty" tone="success" class="flex-1">
          {{ t('adminLessons.saved') }}
        </BaseAlert>
        <p
          v-else-if="dirty"
          class="flex items-center gap-2 text-sm font-medium text-amber-700 dark:text-amber-300"
          role="status"
          data-testid="unsaved"
        >
          <span class="size-2 rounded-full bg-amber-500" aria-hidden="true" />
          {{ t('adminSettings.unsaved') }}
        </p>
      </div>
    </form>
    <div
      v-else
      class="h-96 animate-pulse rounded-2xl bg-white/60 ring-1 ring-zinc-950/5 dark:bg-zinc-900/50 dark:ring-white/10"
      aria-busy="true"
    />
  </div>
</template>
