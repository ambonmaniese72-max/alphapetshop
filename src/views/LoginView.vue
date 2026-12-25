<script setup lang="ts">
import { ref, onMounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useAuth } from '@/composables/useAuth'

const APK_DOWNLOAD_URL = '/downloads/alpha-petshop-center.apk'

const router = useRouter()
const route = useRoute()
const { signIn, signUp, loading, authError } = useAuth()

const mode = ref<'login' | 'signup'>('login')
const fullName = ref('')
const phone = ref('')
const note = ref('')
const email = ref('')
const password = ref('')
const confirmPassword = ref('')
const showPassword = ref(false)
const localError = ref<string | null>(null)
const successMsg = ref<string | null>(null)
const logoFailed = ref(false)
const isNativeApp = ref(false)
const showApkPopup = ref(false)

onMounted(() => {
  const cap = (window as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor
  isNativeApp.value = Boolean(cap?.isNativePlatform?.())
  if (!isNativeApp.value && /Android/i.test(navigator.userAgent)) {
    showApkPopup.value = true
  }
})

function switchMode(next: 'login' | 'signup') {
  mode.value = next
  localError.value = null
  successMsg.value = null
  authError.value = null
}

async function handleSubmit() {
  localError.value = null
  successMsg.value = null

  if (mode.value === 'login') {
    if (!email.value.trim() || !password.value) {
      localError.value = 'Email dan password wajib diisi.'
      return
    }

    const res = await signIn(email.value, password.value)
    if (!res.ok) {
      localError.value = res.error ?? 'Login gagal.'
      return
    }

    const rawRedirect = route.query.redirect
    const redirectPath =
      typeof rawRedirect === 'string' && rawRedirect.startsWith('/') && !rawRedirect.startsWith('//')
        ? rawRedirect
        : '/'

    await router.replace(redirectPath)
    return
  }

  if (!fullName.value.trim() || !email.value.trim() || !password.value) {
    localError.value = 'Nama lengkap, email, dan password wajib diisi.'
    return
  }
  if (password.value.length < 6) {
    localError.value = 'Password minimal 6 karakter.'
    return
  }
  if (password.value !== confirmPassword.value) {
    localError.value = 'Konfirmasi password tidak cocok.'
    return
  }

  const res = await signUp({
    fullName: fullName.value,
    email: email.value,
    password: password.value,
    phone: phone.value,
    note: note.value,
  })
  if (!res.ok) {
    localError.value = res.error ?? 'Pendaftaran gagal.'
    return
  }

  const registeredEmail = email.value.trim()
  password.value = ''
  confirmPassword.value = ''
  fullName.value = ''
  phone.value = ''
  note.value = ''
  mode.value = 'login'
  email.value = registeredEmail
  successMsg.value = res.emailConfirmRequired
    ? 'Pendaftaran terkirim! Minta admin mengaktifkan akun (dan matikan Confirm email di Supabase Auth jika perlu).'
    : 'Pendaftaran berhasil! Akun kamu sedang menunggu persetujuan admin sebelum bisa masuk.'
}
</script>

<template>
  <div class="min-h-screen flex items-center justify-center bg-gradient-to-br from-sky-50 via-white to-blue-50 text-slate-800 p-4">
    <div class="w-full max-w-sm rounded-2xl border border-blue-100 bg-white p-6 shadow-lg shadow-blue-900/5">
      <div class="mb-5 text-center">
        <img
          v-if="!logoFailed"
          src="/logos/alpha.png"
          alt="Alpha Petshop"
          class="mx-auto mb-3 h-14 w-14 object-contain"
          @error="logoFailed = true"
        />
        <p class="text-xs font-semibold uppercase tracking-wider text-blue-600">Alpha Petshop</p>
        <h1 class="mt-1 text-xl font-bold tracking-tight text-slate-900">
          {{ mode === 'login' ? 'Login Staff Internal' : 'Daftar Akun Staff' }}
        </h1>
        <p class="mt-1 text-xs text-slate-500">
          {{
            mode === 'login'
              ? 'Akses khusus karyawan terdaftar yang sudah disetujui admin.'
              : 'Setelah daftar, akun akan menunggu persetujuan admin/owner.'
          }}
        </p>
      </div>

      <div class="mb-4 grid grid-cols-2 rounded-lg border border-slate-200 bg-slate-50 p-1">
        <button
          type="button"
          class="rounded-md py-1.5 text-xs font-semibold transition"
          :class="mode === 'login' ? 'bg-white text-blue-700 shadow-sm' : 'text-slate-500 hover:text-slate-700'"
          @click="switchMode('login')"
        >
          Masuk
        </button>
        <button
          type="button"
          class="rounded-md py-1.5 text-xs font-semibold transition"
          :class="mode === 'signup' ? 'bg-white text-blue-700 shadow-sm' : 'text-slate-500 hover:text-slate-700'"
          @click="switchMode('signup')"
        >
          Daftar Akun
        </button>
      </div>

      <p
        v-if="successMsg"
        class="mb-4 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-700"
      >
        {{ successMsg }}
      </p>

      <form class="space-y-3.5" @submit.prevent="handleSubmit">
        <template v-if="mode === 'signup'">
          <div>
            <label for="fullName" class="mb-1 block text-xs font-medium text-slate-700">
              Nama Lengkap
            </label>
            <input
              id="fullName"
              v-model="fullName"
              type="text"
              autocomplete="name"
              required
              placeholder="Contoh: Budi Santoso"
              class="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 focus:outline-none"
            />
          </div>

          <div class="grid grid-cols-2 gap-2.5">
            <div>
              <label for="phone" class="mb-1 block text-xs font-medium text-slate-700">
                No. HP (opsional)
              </label>
              <input
                id="phone"
                v-model="phone"
                type="tel"
                autocomplete="tel"
                placeholder="08..."
                class="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 focus:outline-none"
              />
            </div>
            <div>
              <label for="note" class="mb-1 block text-xs font-medium text-slate-700">
                Outlet / Posisi
              </label>
              <input
                id="note"
                v-model="note"
                type="text"
                placeholder="Kasir / Groomer"
                class="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 focus:outline-none"
              />
            </div>
          </div>
        </template>

        <div>
          <label for="email" class="mb-1 block text-xs font-medium text-slate-700">
            Email Staff
          </label>
          <input
            id="email"
            v-model="email"
            type="email"
            autocomplete="email"
            required
            placeholder="nama@gmail.com"
            class="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 focus:outline-none"
          />
        </div>

        <div>
          <label for="password" class="mb-1 block text-xs font-medium text-slate-700">
            Password
          </label>
          <div class="relative">
            <input
              id="password"
              v-model="password"
              :type="showPassword ? 'text' : 'password'"
              :autocomplete="mode === 'login' ? 'current-password' : 'new-password'"
              required
              :placeholder="mode === 'login' ? 'Masukkan password' : 'Minimal 6 karakter'"
              class="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 pr-16 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 focus:outline-none"
            />
            <button
              type="button"
              class="absolute inset-y-0 right-0 px-3 text-xs font-medium text-blue-600 hover:text-blue-700"
              @click="showPassword = !showPassword"
            >
              {{ showPassword ? 'Sembunyi' : 'Lihat' }}
            </button>
          </div>
        </div>

        <div v-if="mode === 'signup'">
          <label for="confirmPassword" class="mb-1 block text-xs font-medium text-slate-700">
            Ulangi Password
          </label>
          <input
            id="confirmPassword"
            v-model="confirmPassword"
            :type="showPassword ? 'text' : 'password'"
            autocomplete="new-password"
            required
            placeholder="Ketik ulang password"
            class="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 focus:outline-none"
          />
        </div>

        <p
          v-if="localError || authError"
          class="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-600"
        >
          {{ localError || authError }}
        </p>

        <button
          type="submit"
          :disabled="loading"
          class="w-full rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-700 disabled:opacity-50"
        >
          {{
            loading
              ? mode === 'login'
                ? 'Memverifikasi...'
                : 'Mendaftarkan...'
              : mode === 'login'
                ? 'Masuk'
                : 'Kirim Pendaftaran'
          }}
        </button>
      </form>

      <div v-if="!isNativeApp" class="mt-5 border-t border-slate-100 pt-4 text-center">
        <button
          type="button"
          class="text-xs font-medium text-blue-600 hover:text-blue-700 hover:underline"
          @click="showApkPopup = true"
        >
          Download Aplikasi Android (.APK)
        </button>
      </div>
    </div>

    <div
      v-if="showApkPopup"
      class="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-[2px]"
      @click.self="showApkPopup = false"
    >
      <div class="w-full max-w-xs rounded-2xl border border-blue-100 bg-white p-5 text-center shadow-xl">
        <p class="text-xs font-semibold uppercase tracking-wider text-blue-600">Versi Android</p>
        <h2 class="mt-1 text-base font-bold text-slate-900">Install Alpha Petshop Center</h2>
        <p class="mt-1.5 text-xs text-slate-500">
          Gunakan aplikasi Android agar akses kasir lebih cepat dan stabil. Pengguna iPhone tetap lewat browser.
        </p>
        <div class="mt-4 flex flex-col gap-2">
          <a
            :href="APK_DOWNLOAD_URL"
            download="alpha-petshop-center.apk"
            class="w-full rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-blue-700"
            @click="showApkPopup = false"
          >
            Download APK
          </a>
          <button
            type="button"
            class="w-full rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-medium text-slate-600 transition hover:bg-slate-50"
            @click="showApkPopup = false"
          >
            Lanjut lewat Web
          </button>
        </div>
      </div>
    </div>
  </div>
</template>