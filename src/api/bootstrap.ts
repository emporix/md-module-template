import { createApiClient } from '@emporix/api-calls/next'
import { useLayoutEffect, useRef } from 'react'
import type { AppState } from '../models/AppState.model'

type HostSettings = Pick<AppState, 'emporixApiUrl' | 'onError'>

let credentials = { tenant: '', token: '' }
// Latest host handler, read when a 401 arrives
let onHostError: AppState['onError'] = undefined
let isClientReady = false

/** The only home of the base-URL fallback rule. Throws when both sources are blank. */
export const resolveApiBaseUrl = (
  hostUrl: string | null | undefined,
  buildUrl: string | undefined
): string => {
  const host = hostUrl?.trim()
  if (host) return host
  const build = buildUrl?.trim()
  if (build) return build
  throw new Error(
    'Emporix API base URL is not configured: appState.emporixApiUrl is empty and VITE_API_URL is not configured'
  )
}

/** Passed to createApiClient as onUnauthorized. Never retries; the request always rejects with the 401. */
const reportUnauthorized = (error: unknown): Promise<boolean> => {
  // Read now, not at init time, so the latest host handler is used
  const handler = onHostError
  if (handler) {
    try {
      // Not awaited: the immediate `false` (no retry) must stand. An async
      // handler (e.g. the dashboard's re-authentication) may reject; catch
      // and log that so it cannot leak as an unhandled rejection.
      const result = handler(error) as unknown
      if (
        result &&
        typeof (result as PromiseLike<unknown>).then === 'function'
      ) {
        Promise.resolve(result as PromiseLike<unknown>).catch((reason) => {
          // Leave a trace without changing the no-retry contract.
          console.warn('appState.onError rejected after a 401:', reason)
        })
      }
    } catch {
      // the 401 rejection must win
    }
  }
  return Promise.resolve(false)
}

const initApiClient = (hostApiUrl: string | null | undefined): void => {
  // Base URL is constant per host session
  if (isClientReady) return
  // May throw; the flag then stays false
  const baseURL = resolveApiBaseUrl(hostApiUrl, import.meta.env.VITE_API_URL)
  createApiClient({
    baseURL,
    getAccessToken: () => credentials.token,
    getTenant: () => credentials.tenant,
    onUnauthorized: reportUnauthorized,
  })
  isClientReady = true
}

export const setApiCredentials = (
  tenant: string,
  token: string,
  host?: HostSettings
): void => {
  credentials = { tenant, token }
  onHostError = host?.onError
  initApiClient(host?.emporixApiUrl)
}

/**
 * Keeps the shared axios client in sync with host credentials and settings.
 * useLayoutEffect runs before child useEffect fetches while avoiding render-phase side effects.
 */
export const useApiCredentials = (
  tenant: string,
  token: string,
  host?: HostSettings
): void => {
  const emporixApiUrl = host?.emporixApiUrl
  const onError = host?.onError
  const previousRef = useRef<{
    tenant: string
    token: string
    emporixApiUrl: AppState['emporixApiUrl']
    onError: AppState['onError']
  }>({ tenant: '', token: '', emporixApiUrl: undefined, onError: undefined })

  useLayoutEffect(() => {
    if (
      previousRef.current.tenant !== tenant ||
      previousRef.current.token !== token ||
      previousRef.current.emporixApiUrl !== emporixApiUrl ||
      previousRef.current.onError !== onError
    ) {
      setApiCredentials(tenant, token, { emporixApiUrl, onError })
      // Only after a successful call: a configuration throw must not mark
      // these inputs as applied. In React a commit-phase throw unmounts the
      // remote (an error boundary reconciles without reusing children), so a
      // remount starts with a fresh ref — the real recovery guarantee is that
      // the init-once flag is only set on success. Writing the ref after the
      // call keeps it truthful about what was applied (mock-level guard in
      // bootstrap.test.ts).
      previousRef.current = { tenant, token, emporixApiUrl, onError }
    }
  }, [tenant, token, emporixApiUrl, onError])
}
