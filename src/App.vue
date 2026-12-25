<script setup lang="ts">
import { ref, computed, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import {
  BedDouble,
  Stethoscope,
  ShoppingCart,
  Scissors,
  Sun,
  Moon,
  Languages,
  Menu,
  X,
  LogOut,
} from 'lucide-vue-next'
import { Button } from '@/components/ui/button'
import BranchSwitcher from '@/components/layout/BranchSwitcher.vue'
import SidebarNav from '@/components/layout/SidebarNav.vue'
import BillingTabs from '@/components/billing/BillingTabs.vue'
import MedicalTabs from '@/components/medical/MedicalTabs.vue'
import { useI18n } from '@/composables/useI18n'
import { useActiveBranch } from '@/composables/useActiveBranch'
import { useAuth } from '@/composables/useAuth'

const THEME_KEY = 'app-theme'
const route = useRoute()
const router = useRouter()
const { locale, toggleLocale, t } = useI18n()
const { activeBranch } = useActiveBranch()
const { profile, user, role, signOut } = useAuth()

const initialDark =
  typeof localStorage !== 'undefined' && localStorage.getItem(THEME_KEY) === 'dark'
const isDark = ref(initialDark)
if (typeof document !== 'undefined') {
  document.documentElement.classList.toggle('dark', isDark.value)
}

const isMobileMenuOpen = ref(false)

const isLoginPage = computed(() => route.meta.guestOnly === true || route.path === '/login')
const isBillingRoute = computed(() => route.path.startsWith('/billing'))
const isMedicalRoute = computed(() => route.path.startsWith('/medical'))
const staffEmail = computed(() => profile.value?.email ?? user.value?.email ?? '-')
const staffRole = computed(() => role.value ?? '-')

watch(
  () => route.path,
  () => {
    isMobileMenuOpen.value = false
  }
)

const toggleTheme = () => {
  isDark.value = !isDark.value
  document.documentElement.classList.toggle('dark', isDark.value)
  if (typeof localStorage !== 'undefined') {
    localStorage.setItem(THEME_KEY, isDark.value ? 'dark' : 'light')
  }
}

const handleSignOut = async () => {
  isMobileMenuOpen.value = false
  await signOut()
  await router.replace('/login')
}

const mobileNav = computed(() => [
  { to: '/hotel', matchPrefix: '/hotel', label: 'Hotel', icon: BedDouble, isCenter: false },
  { to: '/medical', matchPrefix: '/medical', label: 'RME Vet', icon: Stethoscope, isCenter: false },
  { to: '/billing/pos', matchPrefix: '/billing', label: 'POS', icon: ShoppingCart, isCenter: true },
  { to: '/grooming', matchPrefix: '/grooming', label: 'Grooming', icon: Scissors, isCenter: false },
])

const isMobileActive = (prefix: string) => route.path.startsWith(prefix)
</script>

<template>
  <div v-if="isLoginPage" class="min-h-screen bg-background text-foreground">
    <RouterView />
  </div>

  <div v-else class="min-h-screen bg-background text-foreground flex flex-col md:flex-row">

    <!-- Mobile Drawer Overlay -->
    <div
      v-if="isMobileMenuOpen"
      class="md:hidden fixed inset-0 z-50 bg-black/50 flex"
      @click.self="isMobileMenuOpen = false"
    >
      <aside class="w-72 max-w-[82vw] bg-background h-full border-r border-border p-4 flex flex-col justify-between overflow-y-auto">
        <div class="space-y-4">
          <div class="flex items-center justify-between px-1">
            <div>
              <h2 class="text-base font-bold tracking-tight">{{ activeBranch.name }}</h2>
              <p class="text-xs text-muted-foreground">Clinic &bull; Retail &bull; POS</p>
            </div>
            <Button variant="ghost" size="icon" class="h-8 w-8" @click="isMobileMenuOpen = false">
              <X class="h-4 w-4" />
            </Button>
          </div>
          <BranchSwitcher class="px-1" />
          <SidebarNav @navigate="isMobileMenuOpen = false" />
        </div>

        <div class="space-y-2 pt-4 border-t border-border">
          <div class="flex items-center justify-between gap-2 px-1">
            <div class="min-w-0">
              <p class="text-xs font-medium truncate">{{ staffEmail }}</p>
              <p class="text-[11px] text-muted-foreground capitalize">{{ staffRole }}</p>
            </div>
            <Button
              variant="ghost"
              size="sm"
              class="h-8 px-2 gap-1.5 text-destructive hover:text-destructive shrink-0"
              @click="handleSignOut"
            >
              <LogOut class="h-4 w-4" />
              <span>Logout</span>
            </Button>
          </div>
          <div class="flex gap-2">
            <Button variant="outline" size="sm" class="flex-1 justify-start gap-2" @click="toggleTheme">
              <component :is="isDark ? Sun : Moon" class="h-4 w-4" />
              <span>{{ isDark ? t.lightMode : t.darkMode }}</span>
            </Button>
            <Button variant="outline" size="sm" class="px-2.5 gap-1.5 font-semibold" @click="toggleLocale">
              <Languages class="h-4 w-4" />
              <span>{{ locale.toUpperCase() }}</span>
            </Button>
          </div>
        </div>
      </aside>
    </div>

    <!-- Sidebar Desktop -->
    <aside class="hidden md:flex w-64 flex-col border-r border-border p-4 justify-between shrink-0">
      <div class="space-y-5">
        <div class="px-2 space-y-2.5">
          <div>
            <h2 class="text-base font-bold tracking-tight">{{ activeBranch.name }}</h2>
            <p class="text-xs text-muted-foreground">Clinic &bull; Retail &bull; POS</p>
          </div>
          <BranchSwitcher />
        </div>
        <SidebarNav />
      </div>

      <div class="space-y-2 pt-4 border-t border-border">
        <div class="flex items-center justify-between gap-2 px-1">
          <div class="min-w-0">
            <p class="text-xs font-medium truncate">{{ staffEmail }}</p>
            <p class="text-[11px] text-muted-foreground capitalize">{{ staffRole }}</p>
          </div>
          <Button
            variant="ghost"
            size="sm"
            class="h-8 px-2 gap-1.5 text-destructive hover:text-destructive shrink-0"
            @click="handleSignOut"
          >
            <LogOut class="h-4 w-4" />
            <span>Logout</span>
          </Button>
        </div>
        <div class="flex gap-2">
          <Button variant="outline" size="sm" class="flex-1 justify-start gap-2" @click="toggleTheme">
            <component :is="isDark ? Sun : Moon" class="h-4 w-4" />
            <span>{{ isDark ? t.lightMode : t.darkMode }}</span>
          </Button>
          <Button variant="outline" size="sm" class="px-2.5 gap-1.5 font-semibold" @click="toggleLocale">
            <Languages class="h-4 w-4" />
            <span>{{ locale.toUpperCase() }}</span>
          </Button>
        </div>
      </div>
    </aside>

    <!-- Main Content -->
    <main class="flex-1 p-4 md:p-6 pb-20 md:pb-6 overflow-x-hidden">
      <BillingTabs v-if="isBillingRoute" class="mb-4 print:hidden" />
      <MedicalTabs v-if="isMedicalRoute" class="mb-4 print:hidden" />
      <RouterView />
    </main>

    <!-- Bottom Nav Mobile (5 slot simetris, POS di tengah) -->
    <nav class="md:hidden fixed bottom-0 left-0 right-0 border-t border-border bg-background flex items-center py-1.5 px-1 z-40">
      <RouterLink
        v-for="item in mobileNav"
        :key="item.to"
        :to="item.to"
        class="flex-1 min-w-0 flex flex-col items-center justify-center gap-0.5 py-1 rounded-md text-[11px] whitespace-nowrap transition-colors"
        :class="
          item.isCenter
            ? isMobileActive(item.matchPrefix)
              ? 'text-primary font-bold'
              : 'text-foreground font-semibold'
            : isMobileActive(item.matchPrefix)
              ? 'text-primary font-semibold'
              : 'text-muted-foreground'
        "
      >
        <div
          v-if="item.isCenter"
          class="flex items-center justify-center h-7 w-11 rounded-full transition-colors"
          :class="isMobileActive(item.matchPrefix) ? 'bg-primary text-primary-foreground' : 'bg-muted text-foreground'"
        >
          <component :is="item.icon" class="h-4 w-4" />
        </div>
        <component v-else :is="item.icon" class="h-5 w-5" />
        <span>{{ item.label }}</span>
      </RouterLink>
      <button
        type="button"
        class="flex-1 min-w-0 flex flex-col items-center justify-center gap-0.5 py-1 rounded-md text-[11px] text-muted-foreground whitespace-nowrap"
        @click="isMobileMenuOpen = true"
      >
        <Menu class="h-5 w-5" />
        <span>Menu</span>
      </button>
    </nav>
  </div>
</template>