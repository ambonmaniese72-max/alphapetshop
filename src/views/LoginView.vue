<script setup lang="ts">
import { ref, onMounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useAuth } from '@/composables/useAuth'

const APK_DOWNLOAD_URL =
  'https://github.com/alphapetshopcenter/alphapetshop/releases/download/latest-apk/alpha-petshop-center.apk'

const router = useRouter()
const route = useRoute()
const { signIn, loading, authError } = useAuth()

const email = ref('')
const password = ref('')
const showPassword = ref(false)
const localError = ref<string | null>(null)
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

async function handleSubmit() {
  localError.value = null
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
}
</script>

<template>
  <div class="min-h-screen flex items-center justify-center bg-gradient-to-br from-sky-50 via-white to-blue-50 text-slate-800 p-4">
    <div class="w-full max-w-sm rounded-2xl border border-blue-100 bg-white p-6 shadow-lg shadow-blue-900/5">
      <div class="mb-6 text-center">
        <img
          v-if="!logoFailed"
          src="/logos/alpha.png"
          alt="Alpha Petshop"
          class="mx-auto mb-3 h-14 w-14 object-contain"
          @error="logoFailed = true"
        />
        <p class="text-xs font-semibold uppercase tracking-wider text-blue-600">Alpha Petshop</p>
        <h1 class="mt-1 text-xl font-bold tracking-tight text-slate-900">Login Staff Internal</h1>
        <p class="mt-1 text-xs text-slate-500">
          Akses khusus karyawan terdaftar. Akun dikelola oleh admin.
        </p>
      </div>

      <form class="space-y-4" @submit.prevent="handleSubmit">
        <div>
          <label for="email" class="mb-1 block text-sm font-medium text-slate-700">
            Email Staff
          </label>
          <input
            id="email"
            v-model="email"
            type="email"
            autocomplete="email"
            required
            placeholder="staff@alphapetshop.local"
            class="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 focus:outline-none"
          />
        </div>

        <div>
          <label for="password" class="mb-1 block text-sm font-medium text-slate-700">
            Password
          </label>
          <div class="relative">
            <input
              id="password"
              v-model="password"
              :type="showPassword ? 'text' : 'password'"
              autocomplete="current-password"
              required
              placeholder="Masukkan password"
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
          {{ loading ? 'Memverifikasi...' : 'Masuk' }}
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

    <!-- Popup Download APK Android -->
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
            target="_blank"
            rel="noopener noreferrer"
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