const env = import.meta.env

/**
 * Demo mode: in-memory mock API with sample data, no backend needed. Read straight from
 * `import.meta.env` (not through `env`) into a top-level constant, so Vite replaces it at build
 * time and production builds drop the demo code entirely.
 */
export const DEMO_MODE = import.meta.env.VITE_DEMO === 'true'

/** A phone number with earlier bookings in the demo data (shown on the demo's notice). */
export const DEMO_RETURNING_CONTACT = '0901234567'

/** Runtime configuration, read from `VITE_*` environment variables. */
export const appConfig = {
  /**
   * Base URL of the backend API. Defaults to `/api/v1`, which the Vite dev server proxies to
   * the backend (see vite.config.ts). In production, serve the API on the same domain or set
   * the full URL, e.g. https://api.example.com/api/v1.
   */
  apiUrl: (env.VITE_API_URL?.trim() || '/api/v1').replace(/\/+$/, ''),
  /** Demo mode: in-memory mock API with sample data, no backend needed. */
  demoMode: DEMO_MODE,
  /** Club name; empty = the translated default ("Giao Lưu Cầu Lông" / "Badminton Class"). */
  clubName: env.VITE_CLUB_NAME?.trim() ?? '',
  requestTimeoutMs: 20_000,
  storageKeys: {
    zaloName: 'badminton:zalo-name',
    colorScheme: 'badminton:color-scheme',
  },
} as const
