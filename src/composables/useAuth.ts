import { computed, ref } from 'vue'
import type { Session, User } from '@supabase/supabase-js'
import { supabase } from '@/lib/supabase'

export type StaffRole = 'admin' | 'owner' | 'manager' | 'cashier' | 'vet' | 'staff'

export interface EmployeeProfile {
  id: string
  auth_user_id: string | null
  name: string | null
  email: string | null
  role: StaffRole | string
  branch_id: string | null
  allowed_branches: string[] | null
  is_active: boolean
}

const session = ref<Session | null>(null)
const user = ref<User | null>(null)
const profile = ref<EmployeeProfile | null>(null)
const initialized = ref(false)
const loading = ref(false)
const authError = ref<string | null>(null)

let initPromise: Promise<void> | null = null
let listenerRegistered = false

async function fetchEmployeeProfile(authUserId: string): Promise<EmployeeProfile | null> {
  const { data, error } = await supabase
    .from('employees')
    .select('id, auth_user_id, name, email, role, branch_id, allowed_branches, is_active')
    .eq('auth_user_id', authUserId)
    .maybeSingle()

  if (error) {
    console.error('Failed to load employee profile:', error.message)
    return null
  }
  return data as EmployeeProfile | null
}

async function syncSession(nextSession: Session | null) {
  session.value = nextSession
  user.value = nextSession?.user ?? null

  if (nextSession?.user) {
    profile.value = await fetchEmployeeProfile(nextSession.user.id)
  } else {
    profile.value = null
  }
}

export function useAuth() {
  const isAuthenticated = computed(() => Boolean(session.value && user.value))
  const isActiveStaff = computed(() => Boolean(profile.value && profile.value.is_active))
  const role = computed(() => profile.value?.role ?? null)

  const allowedBranches = computed<string[]>(() => {
    if (!profile.value) return []
    const list = Array.isArray(profile.value.allowed_branches)
      ? profile.value.allowed_branches.filter(Boolean)
      : []
    if (list.length > 0) return list
    return profile.value.branch_id ? [profile.value.branch_id] : []
  })

  function canAccessBranch(branchId: string) {
    if (!profile.value) return false
    if (['admin', 'owner'].includes(profile.value.role)) return true
    return allowedBranches.value.includes(branchId)
  }

  async function initAuth() {
    if (initialized.value) return
    if (initPromise) return initPromise

    initPromise = (async () => {
      loading.value = true
      authError.value = null
      try {
        const { data, error } = await supabase.auth.getSession()
        if (error) throw error
        await syncSession(data.session)

        if (!listenerRegistered) {
          listenerRegistered = true
          supabase.auth.onAuthStateChange((_event, nextSession) => {
            session.value = nextSession
            user.value = nextSession?.user ?? null
            if (!nextSession?.user) {
              profile.value = null
              return
            }
            if (profile.value?.auth_user_id !== nextSession.user.id) {
              setTimeout(() => {
                void syncSession(nextSession)
              }, 0)
            }
          })
        }
      } catch (err) {
        authError.value = err instanceof Error ? err.message : 'Gagal memuat sesi login.'
      } finally {
        initialized.value = true
        loading.value = false
      }
    })()

    return initPromise
  }

  async function signIn(email: string, password: string) {
    loading.value = true
    authError.value = null
    try {
      const { data, error } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      })
      if (error) throw error

      await syncSession(data.session)

      if (!profile.value || !profile.value.is_active) {
        await supabase.auth.signOut()
        await syncSession(null)
        throw new Error('Akun belum terdaftar sebagai staff aktif di tabel employees.')
      }

      return { ok: true as const }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Login gagal.'
      authError.value = msg
      return { ok: false as const, error: msg }
    } finally {
      loading.value = false
    }
  }

  async function signOut() {
    loading.value = true
    authError.value = null
    try {
      const { error } = await supabase.auth.signOut()
      if (error) throw error
      await syncSession(null)
    } finally {
      loading.value = false
    }
  }

  function hasRole(allowed?: string[]) {
    if (!allowed || allowed.length === 0) return true
    if (!profile.value?.role) return false
    return allowed.includes(profile.value.role)
  }

  return {
    session,
    user,
    profile,
    role,
    allowedBranches,
    canAccessBranch,
    initialized,
    loading,
    authError,
    isAuthenticated,
    isActiveStaff,
    initAuth,
    signIn,
    signOut,
    hasRole,
  }
}