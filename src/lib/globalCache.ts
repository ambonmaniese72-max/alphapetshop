import { supabase } from '@/lib/supabase'

interface CacheEntry<T = unknown> {
  data: T
  updatedAt: number
  staleMs: number
  maxAgeMs: number
}

export interface CachedFetchOptions {
  staleMs?: number
  maxAgeMs?: number
  force?: boolean
  onBackgroundUpdate?: (data: any) => void
}

const DEFAULT_STALE_MS = 60_000
const DEFAULT_MAX_AGE_MS = 30 * 60_000

const store = new Map<string, CacheEntry>()
const inflight = new Map<string, Promise<unknown>>()

let authGuardRegistered = false
let lastAuthUserId: string | null = null

export function initGlobalCacheGuard() {
  if (authGuardRegistered) return
  authGuardRegistered = true

  supabase.auth.onAuthStateChange((event, nextSession) => {
    const nextUserId = nextSession?.user?.id ?? null
    if (event === 'SIGNED_OUT' || !nextSession) {
      clearAllCache()
      lastAuthUserId = null
      return
    }
    if (lastAuthUserId && lastAuthUserId !== nextUserId) {
      clearAllCache()
    }
    lastAuthUserId = nextUserId
  })
}

export function getCached<T>(key: string, maxAgeMs = DEFAULT_MAX_AGE_MS): T | undefined {
  const entry = store.get(key)
  if (!entry) return undefined
  const age = Date.now() - entry.updatedAt
  if (age > Math.min(entry.maxAgeMs, maxAgeMs)) {
    store.delete(key)
    return undefined
  }
  return entry.data as T
}

export function setCache<T>(
  key: string,
  data: T,
  staleMs = DEFAULT_STALE_MS,
  maxAgeMs = DEFAULT_MAX_AGE_MS
) {
  store.set(key, {
    data,
    updatedAt: Date.now(),
    staleMs,
    maxAgeMs,
  })
}

export function invalidateCache(prefix: string) {
  for (const key of Array.from(store.keys())) {
    if (key === prefix || key.startsWith(prefix)) {
      store.delete(key)
    }
  }
}

export function clearAllCache() {
  store.clear()
  inflight.clear()
}

export function cachedFetch<T>(
  key: string,
  fetcher: () => Promise<T>,
  options: CachedFetchOptions = {}
): Promise<T> {
  const staleMs = options.staleMs ?? DEFAULT_STALE_MS
  const maxAgeMs = options.maxAgeMs ?? DEFAULT_MAX_AGE_MS
  const entry = store.get(key)
  const age = entry ? Date.now() - entry.updatedAt : Infinity

  const runNetwork = (): Promise<T> => {
    if (!options.force) {
      const existing = inflight.get(key)
      if (existing) return existing as Promise<T>
    }

    const promise = fetcher()
      .then((data) => {
        if (inflight.get(key) === promise) {
          setCache(key, data, staleMs, maxAgeMs)
        }
        return data
      })
      .finally(() => {
        if (inflight.get(key) === promise) {
          inflight.delete(key)
        }
      })

    inflight.set(key, promise)
    return promise
  }

  if (!options.force && entry && age <= maxAgeMs) {
    if (age < staleMs) {
      return Promise.resolve(entry.data as T)
    }
    // Stale-while-revalidate: kembalikan data lama instan, refresh di belakang layar
    runNetwork()
      .then((fresh) => {
        options.onBackgroundUpdate?.(fresh)
      })
      .catch(() => {
        // Pertahankan data cache jika refresh latar gagal
      })
    return Promise.resolve(entry.data as T)
  }

  return runNetwork()
}