import { computed } from 'vue'
import { useRoute, useRouter, type LocationQueryRaw } from 'vue-router'

/**
 * The week chosen in the URL (`?week=<label>`), as on the admin and members pages. The current
 * week is left out of the URL, so links stay clean by default.
 *
 * @param currentWeek label of the current week (once known)
 */
export function useWeekQuery(currentWeek: () => string | undefined) {
  const route = useRoute()
  const router = useRouter()

  /** Label chosen in the URL, or undefined for the current week. */
  const selectedWeek = computed(() => {
    const week = route.query.week
    return typeof week === 'string' && week ? week : undefined
  })

  /** Shows a week (undefined = current), keeping the rest of the URL and applying `changes`. */
  function selectWeek(week: string | undefined, changes: LocationQueryRaw = {}) {
    return router.replace({
      query: {
        ...route.query,
        ...changes,
        week: week && week !== currentWeek() ? week : undefined,
      },
    })
  }

  return { selectedWeek, selectWeek }
}
