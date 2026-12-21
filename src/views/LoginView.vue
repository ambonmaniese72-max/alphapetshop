<script setup lang="ts">
import { ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useAuth } from '@/composables/useAuth'

const router = useRouter()
const route = useRoute()
const { signIn, loading, authError } = useAuth()

const email = ref('')
const password = ref('')
const showPassword = ref(false)
const localError = ref<string | null>(null)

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
  <div class="min-h-screen flex items-center justify-center bg-slate-950 text-slate-100 p-4">
    <div class="w-full max-w-sm rounded-xl border border-slate-800 bg-slate-900 p-6 shadow-xl">
      <div class="mb-6">
        <p class="text-xs font-medium uppercase tracking-wider text-sky-400">Alpha Petshop</p>
        <h1 class="mt-1 text-xl font-semibold tracking-tight">Login Staff Internal</h1>
        <p class="mt-1 text-sm text-slate-400">
          Akses khusus karyawan terdaftar. Akun dibuat dan dikelola oleh admin.
        </p>
      </div>

      <form class="space-y-4" @submit.prevent="handleSubmit">
        <div>
          <label for="email" class="mb-1 block text-sm font-medium text-slate-300">
            Email Staff
          </label>
          <input
            id="email"
            v-model="email"
            type="email"
            autocomplete="email"
            required
            placeholder="staff@alphapetshop.local"
            class="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:border-sky-500 focus:outline-none"
          />
        </div>

        <div>
          <label for="password" class="mb-1 block text-sm font-medium text-slate-300">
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
              class="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 pr-16 text-sm text-white focus:border-sky-500 focus:outline-none"
            />
            <button
              type="button"
              class="absolute inset-y-0 right-0 px-3 text-xs font-medium text-slate-400 hover:text-slate-200"
              @click="showPassword = !showPassword"
            >
              {{ showPassword ? 'Sembunyi' : 'Lihat' }}
            </button>
          </div>
        </div>

        <p
          v-if="localError || authError"
          class="rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs text-red-300"
        >
          {{ localError || authError }}
        </p>

        <button
          type="submit"
          :disabled="loading"
          class="w-full rounded-lg bg-sky-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-sky-500 disabled:opacity-50"
        >
          {{ loading ? 'Memverifikasi...' : 'Masuk' }}
        </button>
      </form>
    </div>
  </div>
</template>