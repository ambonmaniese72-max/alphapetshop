<script setup lang="ts">
import { ref, computed, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import {
  LayoutDashboard,
  Stethoscope,
  ReceiptText,
  Package,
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
import { useI18n } from '@/composables/useI18n'
import { useActiveBranch } from '@/composables/useActiveBranch'
import { useAuth } from '@/composables/useAuth'

const route = useRoute()
const router = useRouter()
const { locale, toggleLocale, t } = useI18n()
const { activeBranch } = useActiveBranch()
const { profile, user, role, signOut } = useAuth()

const isDark = ref(false)
const isMobileMenuOpen = ref(false)

const isLoginPage = computed(() => route.meta.guestOnly === true || route.path === '/login')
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
}

const handleSignOut = async () => {
  isMobileMenuOpen.value = false
  await signOut()
  await router.replace('/login')
}

const mobileNav = computed(() => [
  { to: '/', label: 'Home', icon: LayoutDashboard },
  { to: '/medical', label: 'Medical', icon: Stethoscope },
  { to: '/billing/pos', label: 'Billing', icon: ReceiptText },
  { to: '/products', label: 'Products', icon: Package },
])
</script>

<template>
  <div v-if="isLoginPage" class="min-h-screen bg-background text-foreground">
    <RouterView />
  </div>

  <div v-else class="min-h-screen bg-background text-foreground flex flex-col md:flex-row">
    <!-- Mobile Top Header -->
    <header class="md:hidden sticky top-0 z-40 flex items-center justify-between gap-2 border-b border-border bg-background/95 backdrop-blur px-4 py-2.5">
      <div class="min-w-0 flex-1">
        <h2 class="text-sm font-bold tracking-tight leading-tight truncate">{{ activeBranch.name }}</h2>
        <BranchSwitcher compact />
      </div>
      <div class="flex items-center gap-1.5 shrink-0">
        <Button variant="outline" size="icon" class="h-8 w-8" @click="toggleTheme">
          <component :is="isDark ? Sun : Moon" class="h-4 w-4" />
        </Button>
        <Button variant="outline" size="sm" class="h-8 px-2 gap-1 text-xs font-semibold" @click="toggleLocale">
          <Languages class="h-3.5 w-3.5" />
          <span>{{ locale.toUpperCase() }}</span>
        </Button>
        <Button variant="outline" size="icon" class="h-8 w-8" @click="isMobileMenuOpen = true">
          <Menu class="h-4 w-4" />
        </Button>
      </div>
    </header>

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
              <p class="text-xs text-muted-foreground">Surabaya • Clinic & Retail</p>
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
            <p class="text-xs text-muted-foreground">Surabaya • Clinic & Retail</p>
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
      <RouterView />
    </main>

    <!-- Bottom Nav Mobile -->
    <nav class="md:hidden fixed bottom-0 left-0 right-0 border-t border-border bg-background flex justify-around py-2 px-1 z-40">
      <RouterLink
        v-for="item in mobileNav"
        :key="item.to"
        :to="item.to"
        class="flex flex-col items-center gap-1 px-3 py-1 rounded-md text-xs"
        :class="route.path.startsWith(item.to) && (item.to !== '/' || route.path === '/') ? 'text-primary font-semibold' : 'text-muted-foreground'"
      >
        <component :is="item.icon" class="h-5 w-5" />
        <span>{{ item.label }}</span>
      </RouterLink>
      <button
        type="button"
        class="flex flex-col items-center gap-1 px-3 py-1 rounded-md text-xs text-muted-foreground"
        @click="isMobileMenuOpen = true"
      >
        <Menu class="h-5 w-5" />
        <span>Menu</span>
      </button>
    </nav>
  </div>
</template>