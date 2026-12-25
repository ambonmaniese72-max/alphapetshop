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

export interface SignUpPayload {
  fullName: string
  email: string
  password: string
  phone?: string
  note?: string
}

const session = ref<Session | null>(null)
const user = ref<User | null>(null)
const profile = ref<EmployeeProfile | null>(null)
const initialized = ref(false)
const loading = ref(false)
const authError = ref<string | null>(null)

let initPromise: Promise<void> | null = null
let listenerRegistered = false

function translateAuthError(message: string): string {
  const lower = message.toLowerCase()
  if (lower.includes('invalid login credentials')) {
    return 'Email atau password salah.'
  }
  if (lower.includes('email not confirmed')) {
    return 'Email belum dikonfirmasi. Minta admin mematikan "Confirm email" di Supabase Auth atau konfirmasi akun ini.'
  }
  if (lower.includes('user already registered')) {
    return 'Email ini sudah terdaftar. Silakan masuk di tab Masuk.'
  }
  if (lower.includes('password should be at least')) {
    return 'Password minimal 6 karakter.'
  }
  return message
}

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

async function ensureSignupRequestRow(
  authUser: User,
  extra?: { fullName?: string; phone?: string; note?: string }
): Promise<'pending' | 'approved' | 'rejected' | 'created' | 'unavailable'> {
  const { data, error } = await supabase
    .from('staff_signup_requests')
    .select('status')
    .eq('auth_user_id', authUser.id)
    .maybeSingle()

  if (error) return 'unavailable'
  if (data?.status) return data.status as 'pending' | 'approved' | 'rejected'

  const meta = (authUser.user_metadata ?? {}) as Record<string, unknown>
  const fallbackName =
    extra?.fullName?.trim() ||
    String(meta.full_name ?? '').trim() ||
    (authUser.email ?? 'staff').split('@')[0] ||
    'staff'

  const { error: insErr } = await supabase.from('staff_signup_requests').insert({
    auth_user_id: authUser.id,
    full_name: fallbackName,
    email: authUser.email ?? '',
    phone: extra?.phone?.trim() || String(meta.phone ?? '').trim() || null,
    requested_note: extra?.note?.trim() || String(meta.requested_note ?? '').trim() || null,
    status: 'pending',
  })

  if (!insErr || insErr.code === '23505') return 'created'
  return 'unavailable'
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
      if (error) throw new Error(translateAuthError(error.message))

      await syncSession(data.session)

      if (profile.value && profile.value.is_active) {
        return { ok: true as const }
      }

      let message = 'Akun belum terdaftar sebagai staff aktif di tabel employees.'
      if (profile.value && !profile.value.is_active) {
        message = 'Akun staff kamu sedang dinonaktifkan. Hubungi admin atau owner.'
      } else if (data.session?.user) {
        const status = await ensureSignupRequestRow(data.session.user, {
          note: 'Login dari akun Auth yang belum terhubung',
        })
        if (status === 'pending') {
          message = 'Akun sudah terdaftar dan sedang menunggu persetujuan admin.'
        } else if (status === 'rejected') {
          message = 'Permintaan akun ini ditolak oleh admin. Hubungi owner/admin.'
        } else if (status === 'created') {
          message =
            'Akun login valid, tapi belum dihubungkan ke data karyawan. Permintaan aktivasi otomatis dikirim ke menu Karyawan admin.'
        }
      }

      await supabase.auth.signOut()
      await syncSession(null)
      throw new Error(message)
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Login gagal.'
      authError.value = msg
      return { ok: false as const, error: msg }
    } finally {
      loading.value = false
    }
  }

  async function signUp(payload: SignUpPayload) {
    loading.value = true
    authError.value = null
    try {
      const fullName = payload.fullName.trim()
      const email = payload.email.trim().toLowerCase()
      const phone = payload.phone?.trim() || ''
      const note = payload.note?.trim() || ''

      if (!fullName) throw new Error('Nama lengkap wajib diisi.')
      if (!email) throw new Error('Email wajib diisi.')
      if (payload.password.length < 6) throw new Error('Password minimal 6 karakter.')

      const { data, error } = await supabase.auth.signUp({
        email,
        password: payload.password,
        options: {
          data: {
            signup_source: 'staff_app',
            full_name: fullName,
            phone: phone || null,
            requested_note: note || null,
          },
        },
      })
      if (error) throw new Error(translateAuthError(error.message))

      // Jika Confirm email aktif & email sudah dipakai, Supabase mengembalikan identities kosong
      if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
        throw new Error('Email ini sudah terdaftar. Silakan masuk di tab Masuk.')
      }

      if (data.session?.user) {
        await ensureSignupRequestRow(data.session.user, { fullName, phone, note })
        await supabase.auth.signOut()
        await syncSession(null)
      }

      return {
        ok: true as const,
        emailConfirmRequired: !data.session,
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Pendaftaran gagal.'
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
    signUp,
    signOut,
    hasRole,
  }
}