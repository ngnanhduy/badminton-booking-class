import { createI18n } from 'vue-i18n'

import vi, { type Messages } from './locales/vi'

export const LOCALES = ['vi', 'en'] as const
export type Locale = (typeof LOCALES)[number]

const STORAGE_KEY = 'badminton:locale'

/**
 * Vietnamese is the default and ships with the app. Other languages are separate chunks,
 * downloaded the first time they are used, so most visitors never load them.
 */
const loaders: Record<Exclude<Locale, 'vi'>, () => Promise<{ default: Messages }>> = {
  en: () => import('./locales/en'),
}

/** The language chosen on an earlier visit, else Vietnamese (the class is in Vietnam). */
function savedLocale(): Locale {
  try {
    const saved = localStorage.getItem(STORAGE_KEY)
    if (saved && (LOCALES as readonly string[]).includes(saved)) return saved as Locale
  } catch {
    // Storage unavailable (private mode, tests): use the default.
  }
  return 'vi'
}

export const i18n = createI18n<[Messages], Locale, false>({
  legacy: false,
  locale: 'vi',
  fallbackLocale: 'vi',
  messages: { vi } as Record<Locale, Messages>,
})

/** Global translate function, for code outside components (stores, utils, services). */
export const t = i18n.global.t

export const currentLocale = () => i18n.global.locale.value as Locale

/** Downloads a language's texts once. */
async function loadMessages(locale: Locale) {
  if (locale === 'vi' || i18n.global.availableLocales.includes(locale)) return
  i18n.global.setLocaleMessage(locale, (await loaders[locale]()).default)
}

function applyLocale(locale: Locale) {
  i18n.global.locale.value = locale
  if (typeof document !== 'undefined') document.documentElement.lang = locale
}

/** The last language asked for: a slower download of an earlier choice doesn't override it. */
let requested: Locale = 'vi'

/**
 * Switches the language (downloading its texts if needed) and remembers the choice. If the
 * texts can't be downloaded (offline), the language stays as it is.
 */
export async function setLocale(locale: Locale) {
  requested = locale
  try {
    await loadMessages(locale)
  } catch {
    return
  }
  if (requested !== locale) return
  applyLocale(locale)
  try {
    localStorage.setItem(STORAGE_KEY, locale)
  } catch {
    // Not persisted; the choice still applies until the page is reloaded.
  }
}

/**
 * Applies the language saved on an earlier visit. Resolves at once for Vietnamese; for another
 * language, once its texts are loaded (main.ts mounts the app after that, so nothing flashes).
 * If they can't be loaded, the app stays in Vietnamese.
 */
export async function restoreLocale() {
  const locale = savedLocale()
  requested = locale
  try {
    await loadMessages(locale)
    if (requested === locale) applyLocale(locale)
  } catch {
    // Offline or a failed download: Vietnamese is always available.
  }
}

if (typeof document !== 'undefined') document.documentElement.lang = currentLocale()

/** BCP 47 tag for Intl date/number formatting. */
export const intlLocale = () => (currentLocale() === 'en' ? 'en-GB' : 'vi-VN')
