/**
 * Mirror of the AppState the Emporix Management Dashboard passes to remote modules.
 * Source of truth: Management Dashboard `src/DynamicComponent.tsx` (AppState). Keep in sync.
 * Fields from newer dashboards that are not declared here are ignored.
 * Everything below `token` is optional: older dashboards may omit it.
 */
export type HostCurrency = {
  id?: string
  label?: string
  default?: boolean
  required?: boolean
} // MD may send {}

export type HostUser = {
  userId?: string
  firstName?: string
  lastName?: string
  email?: string
  termsAndConditions?: boolean
}

export type AppState = {
  tenant: string
  language: string
  token: string
  /** Host API base. Blank, null or absent means the build-time VITE_API_URL is used. Resolved once per session. */
  emporixApiUrl?: string | null
  /** Declared only, not wired into the API client. */
  currency?: HostCurrency
  /** Declared only; the client keeps Content-Language '*', so localized fields stay maps. */
  contentLanguage?: string
  /** Declared only. */
  user?: HostUser
  /** Called (not awaited) when an API call answers 401. The call still rejects. */
  onError?: (error: unknown) => void
  /** Declared only (used by the Sites Settings remote). */
  onSitesChanged?: () => void
}
