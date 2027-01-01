import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import axios, { AxiosError } from 'axios'
import type { AppState } from '../models/AppState.model'

// Type-level checks (proven by typecheck, no runtime assertion)
export const minimalAppState: AppState = {
  tenant: 't',
  language: 'en',
  token: 'k',
}
export const fullAppState: AppState = {
  tenant: 't',
  language: 'en',
  token: 'k',
  emporixApiUrl: null,
  currency: { id: 'EUR', label: 'Euro', default: true, required: false },
  contentLanguage: 'en',
  user: {
    userId: 'u1',
    firstName: 'A',
    lastName: 'B',
    email: 'a@b.c',
    termsAndConditions: true,
  },
  onError: () => undefined,
  onSitesChanged: () => undefined,
}

const BUILD_URL = 'https://api.build.example'
const HOST_URL = 'https://api.host.example'
const PATH = '/product/tenant-a/products/p1'

// The hook tests call useApiCredentials as a plain function. Like a mounted
// component: useRef keeps ONE persistent slot across calls, and useLayoutEffect
// re-runs the (synchronous) effect only when the deps array changes — so both
// the previousRef change detection and the deps list are actually exercised.
const hookState = vi.hoisted(() => ({
  ref: undefined as { current: unknown } | undefined,
  lastDeps: undefined as unknown[] | undefined,
}))
vi.mock('react', () => ({
  useLayoutEffect: (effect: () => void, deps?: unknown[]) => {
    const last = hookState.lastDeps
    const changed =
      !deps ||
      !last ||
      deps.length !== last.length ||
      deps.some((dep, i) => !Object.is(dep, last[i]))
    hookState.lastDeps = deps
    if (changed) {
      effect()
    }
  },
  useRef: <T>(initial: T) => {
    if (!hookState.ref) {
      hookState.ref = { current: initial }
    }
    return hookState.ref as { current: T }
  },
}))

type Bootstrap = typeof import('./bootstrap')
type ApiCalls = typeof import('@emporix/api-calls/next')

describe('bootstrap', () => {
  let bootstrap: Bootstrap
  let apiCalls: ApiCalls

  // A bare client without a base URL, so that a test cannot pass on the
  // client a previous test registered.
  const clearApiClient = () => apiCalls.setApiClient(axios.create())

  const okTransport = () =>
    vi.fn(async (config: unknown) => ({
      data: {},
      status: 200,
      statusText: 'OK',
      headers: {},
      config,
    }))

  const unauthorizedTransport = () =>
    vi.fn(async (cfg: unknown) => {
      throw new AxiosError(
        'Request failed with status code 401',
        'ERR_BAD_REQUEST',
        cfg as never,
        null,
        {
          status: 401,
          statusText: 'Unauthorized',
          data: {},
          headers: {},
          config: cfg,
        } as never
      )
    })

  const install = (transport: ReturnType<typeof vi.fn>) => {
    const api = apiCalls.getApiClient()
    api.defaults.adapter = transport as never
    return api
  }

  const baseUrlOfRequest = async (transport = okTransport()) => {
    const api = install(transport)
    await api.get(PATH)
    return (transport.mock.calls[0][0] as { baseURL: string }).baseURL
  }

  beforeEach(async () => {
    vi.resetModules()
    hookState.ref = undefined
    hookState.lastDeps = undefined
    vi.stubEnv('VITE_API_URL', BUILD_URL)
    bootstrap = await import('./bootstrap')
    apiCalls = await import('@emporix/api-calls/next')
    clearApiClient()
  })

  afterEach(() => {
    clearApiClient()
    vi.unstubAllEnvs()
  })

  describe('setApiCredentials base URL (regression)', () => {
    it('uses the host-provided emporixApiUrl instead of the build-time VITE_API_URL', async () => {
      bootstrap.setApiCredentials('tenant-a', 'tok', {
        emporixApiUrl: HOST_URL,
      })

      const transport = okTransport()
      const api = install(transport)
      await api.get(PATH)
      const request = transport.mock.calls[0][0] as {
        baseURL: string
        url: string
      }
      expect(request.baseURL).toBe(HOST_URL)
      expect(request.baseURL).not.toBe(BUILD_URL)
      expect(request.url).toBe(PATH)
    })

    it('trims the build URL on the fallback path', async () => {
      vi.stubEnv('VITE_API_URL', `  ${BUILD_URL} `)
      bootstrap.setApiCredentials('tenant-a', 'tok')

      expect(await baseUrlOfRequest()).toBe(BUILD_URL)
    })

    it.each([undefined, null, '', '   '])(
      'falls back to VITE_API_URL when emporixApiUrl is %j',
      async (emporixApiUrl) => {
        bootstrap.setApiCredentials('tenant-a', 'tok', { emporixApiUrl })

        expect(await baseUrlOfRequest()).toBe(BUILD_URL)
      }
    )

    it('falls back to VITE_API_URL when called without host settings', async () => {
      bootstrap.setApiCredentials('t', 'tok')

      expect(await baseUrlOfRequest()).toBe(BUILD_URL)
    })

    it('throws the configuration error naming both sources when host and build URL are blank', async () => {
      vi.stubEnv('VITE_API_URL', '')

      expect(() =>
        bootstrap.setApiCredentials('tenant-a', 'tok', { emporixApiUrl: '  ' })
      ).toThrow(/emporixApiUrl/)
      expect(() =>
        bootstrap.setApiCredentials('tenant-a', 'tok', { emporixApiUrl: '  ' })
      ).toThrow(/VITE_API_URL/)
    })

    it('keeps the first base URL once initialised', async () => {
      bootstrap.setApiCredentials('tenant-a', 'tok', {
        emporixApiUrl: HOST_URL,
      })
      bootstrap.setApiCredentials('tenant-a', 'tok', {
        emporixApiUrl: 'https://api.other.example',
      })

      expect(await baseUrlOfRequest()).toBe(HOST_URL)
    })
  })

  describe('resolveApiBaseUrl', () => {
    it('prefers the host URL over the build URL', () => {
      expect(bootstrap.resolveApiBaseUrl(HOST_URL, BUILD_URL)).toBe(HOST_URL)
    })

    it('trims the host URL', () => {
      expect(bootstrap.resolveApiBaseUrl(`  ${HOST_URL}  `, BUILD_URL)).toBe(
        HOST_URL
      )
    })

    it.each([null, undefined, '', '   '])(
      'returns the build URL when host is %j',
      (host) => {
        expect(bootstrap.resolveApiBaseUrl(host, BUILD_URL)).toBe(BUILD_URL)
      }
    )

    it('trims the build URL', () => {
      expect(bootstrap.resolveApiBaseUrl(null, `  ${BUILD_URL} `)).toBe(
        BUILD_URL
      )
    })

    it('throws naming both sources when both are blank', () => {
      expect(() => bootstrap.resolveApiBaseUrl('  ', '')).toThrow(
        /emporixApiUrl/
      )
      expect(() => bootstrap.resolveApiBaseUrl(null, undefined)).toThrow(
        /VITE_API_URL/
      )
    })
  })

  describe('useApiCredentials (hook wiring; React scheduler mocked)', () => {
    it('forwards the host settings so the client uses the host base', async () => {
      bootstrap.useApiCredentials('tenant-a', 'tok', {
        emporixApiUrl: HOST_URL,
      })

      expect(await baseUrlOfRequest()).toBe(HOST_URL)
    })

    it('retries initialisation on the same instance once a valid host URL arrives', async () => {
      vi.stubEnv('VITE_API_URL', '')

      expect(() =>
        bootstrap.useApiCredentials('tenant-a', 'tok', { emporixApiUrl: '  ' })
      ).toThrow(/VITE_API_URL/)

      // Mock-level regression guard: real React never keeps the instance
      // after a commit-phase throw (the remount path is the next test), but
      // the persistent mocked hook state pins the fix directly — red on the
      // pre-fix code, where the ref was written before the throw and
      // emporixApiUrl was not compared, so this call was skipped.
      bootstrap.useApiCredentials('tenant-a', 'tok', {
        emporixApiUrl: HOST_URL,
      })

      expect(await baseUrlOfRequest()).toBe(HOST_URL)
    })

    it('recovers across a remount after a failed first initialisation', async () => {
      vi.stubEnv('VITE_API_URL', '')

      expect(() =>
        bootstrap.useApiCredentials('tenant-a', 'tok', { emporixApiUrl: '  ' })
      ).toThrow(/VITE_API_URL/)

      // In real React a commit-phase throw unmounts the remote (or stops at an
      // error boundary) and the next mount starts with fresh hook state. The
      // guarantee that must survive the throw lives in module state: the
      // init-once flag is only set after a successful createApiClient call.
      // Simulate the remount and retry with a usable host URL:
      hookState.ref = undefined
      hookState.lastDeps = undefined

      bootstrap.useApiCredentials('tenant-a', 'tok', {
        emporixApiUrl: HOST_URL,
      })

      expect(await baseUrlOfRequest()).toBe(HOST_URL)
    })

    it('forwards a new onError so the latest handler fires on a 401', async () => {
      const first = vi.fn()
      const second = vi.fn()
      bootstrap.useApiCredentials('tenant-a', 'tok', {
        emporixApiUrl: HOST_URL,
        onError: first,
      })
      bootstrap.useApiCredentials('tenant-a', 'tok', {
        emporixApiUrl: HOST_URL,
        onError: second,
      })
      const api = install(unauthorizedTransport())

      await expect(api.get(PATH)).rejects.toMatchObject({
        response: { status: 401 },
      })
      expect(first).not.toHaveBeenCalled()
      expect(second).toHaveBeenCalledTimes(1)
    })
  })

  describe('401 handling', () => {
    it('reports the 401 to the host onError once and still rejects', async () => {
      const onError = vi.fn()
      bootstrap.setApiCredentials('tenant-a', 'tok', {
        emporixApiUrl: HOST_URL,
        onError,
      })
      const transport = unauthorizedTransport()
      const api = install(transport)

      await expect(api.get(PATH)).rejects.toMatchObject({
        response: { status: 401 },
      })

      expect(onError).toHaveBeenCalledTimes(1)
      expect(onError.mock.calls[0][0]).toMatchObject({
        response: { status: 401 },
      })
      expect(transport).toHaveBeenCalledTimes(1)
    })

    it('calls only the latest onError after a second setApiCredentials', async () => {
      const first = vi.fn()
      const second = vi.fn()
      bootstrap.setApiCredentials('tenant-a', 'tok', {
        emporixApiUrl: HOST_URL,
        onError: first,
      })
      bootstrap.setApiCredentials('tenant-a', 'tok', {
        emporixApiUrl: HOST_URL,
        onError: second,
      })
      const api = install(unauthorizedTransport())

      await expect(api.get(PATH)).rejects.toMatchObject({
        response: { status: 401 },
      })

      expect(first).not.toHaveBeenCalled()
      expect(second).toHaveBeenCalledTimes(1)
    })

    it('does not leak an unhandled rejection when an async onError rejects', async () => {
      // The repo has no @types/node; reach the Node process through a narrow
      // structural type instead of adding a devDependency for one test.
      const proc = (
        globalThis as unknown as {
          process: {
            on(e: 'unhandledRejection', l: (r: unknown) => void): void
            off(e: 'unhandledRejection', l: (r: unknown) => void): void
          }
        }
      ).process
      const unhandled = vi.fn()
      proc.on('unhandledRejection', unhandled)
      try {
        // A plain function, not vi.fn: the mock wrapper attaches its own
        // handler to a returned promise (settledResults), hiding the leak.
        let onErrorCalls = 0
        const onError = () => {
          onErrorCalls += 1
          return Promise.reject(new Error('reauth failed'))
        }
        bootstrap.setApiCredentials('tenant-a', 'tok', {
          emporixApiUrl: HOST_URL,
          onError,
        })
        const api = install(unauthorizedTransport())

        await expect(api.get(PATH)).rejects.toMatchObject({
          response: { status: 401 },
        })
        expect(onErrorCalls).toBe(1)

        // Give the rejected handler promise time to be reported as unhandled.
        await new Promise((resolve) => setTimeout(resolve, 0))
        await new Promise((resolve) => setTimeout(resolve, 10))
        expect(unhandled).not.toHaveBeenCalled()
      } finally {
        proc.off('unhandledRejection', unhandled)
      }
    })

    it('still rejects with the 401 when onError throws', async () => {
      const onError = vi.fn(() => {
        throw new Error('host handler failed')
      })
      bootstrap.setApiCredentials('tenant-a', 'tok', {
        emporixApiUrl: HOST_URL,
        onError,
      })
      const api = install(unauthorizedTransport())

      await expect(api.get(PATH)).rejects.toMatchObject({
        response: { status: 401 },
      })
      expect(onError).toHaveBeenCalledTimes(1)
    })

    it('rejects with the 401 when no onError is provided', async () => {
      bootstrap.setApiCredentials('t', 'tok')
      const transport = unauthorizedTransport()
      const api = install(transport)

      await expect(api.get(PATH)).rejects.toMatchObject({
        response: { status: 401 },
      })
      expect(transport).toHaveBeenCalledTimes(1)
    })
  })
})
