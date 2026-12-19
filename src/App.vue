<script setup lang="ts">
import { ref, computed, watch } from 'vue'
import { useRoute } from 'vue-router'
import {
  LayoutDashboard,
  Users,
  Stethoscope,
  ReceiptText,
  Package,
  Wallet,
  UserCheck,
  Sun,
  Moon,
  ChevronDown,
  Languages,
  Menu,
  X,
} from 'lucide-vue-next'
import { Button } from '@/components/ui/button'
import { useI18n } from '@/composables/useI18n'

interface NavChild {
  to: string
  label: string
}

interface NavItem {
  to: string
  label: string
  icon: any
  children?: NavChild[]
}

const route = useRoute()
const { locale, toggleLocale, t } = useI18n()
const isDark = ref(false)
const isMobileMenuOpen = ref(false)
const openMenus = ref<Record<string, boolean>>({
  '/billing': route.path.startsWith('/billing'),
})

watch(
  () => route.path,
  (path) => {
    if (path.startsWith('/billing')) openMenus.value['/billing'] = true
    isMobileMenuOpen.value = false
  }
)

const toggleMenu = (key: string) => {
  openMenus.value[key] = !openMenus.value[key]
}

const isParentActive = (item: NavItem) => {
  if (item.children) return route.path.startsWith(item.to)
  return route.path === item.to
}

const toggleTheme = () => {
  isDark.value = !isDark.value
  document.documentElement.classList.toggle('dark', isDark.value)
}

const operationNav = computed<NavItem[]>(() => [
  { to: '/', label: t.value.dashboard, icon: LayoutDashboard },
  { to: '/clients', label: t.value.clients, icon: Users },
  { to: '/medical', label: t.value.medical, icon: Stethoscope },
  {
    to: '/billing',
    label: t.value.billing,
    icon: ReceiptText,
    children: [
      { to: '/billing/pos', label: t.value.billingPos },
      { to: '/billing/drafts', label: t.value.billingDrafts },
      { to: '/billing/history', label: t.value.billingHistory },
    ],
  },
])

const managementNav = computed<NavItem[]>(() => [
  { to: '/products', label: t.value.products, icon: Package },
  { to: '/finance', label: t.value.finance, icon: Wallet },
  { to: '/employees', label: locale.value === 'en' ? 'Staff & Attendance' : 'Karyawan & Absensi', icon: UserCheck },
])

const mobileNav = computed(() => [
  { to: '/', label: 'Home', icon: LayoutDashboard },
  { to: '/medical', label: 'Medical', icon: Stethoscope },
  { to: '/billing/pos', label: 'Billing', icon: ReceiptText },
  { to: '/products', label: 'Products', icon: Package },
])
</script>

<template>
  <div class="min-h-screen bg-background text-foreground flex flex-col md:flex-row">
    <!-- Mobile Top Header -->
    <header class="md:hidden sticky top-0 z-40 flex items-center justify-between border-b border-border bg-background/95 backdrop-blur px-4 py-3">
      <div>
        <h2 class="text-sm font-bold tracking-tight leading-tight">Alpha Petshop</h2>
        <p class="text-[11px] text-muted-foreground leading-tight">Surabaya • Clinic & Retail</p>
      </div>
      <div class="flex items-center gap-1.5">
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
        <div class="space-y-6">
          <div class="flex items-center justify-between px-1">
            <div>
              <h2 class="text-base font-bold tracking-tight">Alpha Petshop</h2>
              <p class="text-xs text-muted-foreground">Surabaya • Clinic & Retail</p>
            </div>
            <Button variant="ghost" size="icon" class="h-8 w-8" @click="isMobileMenuOpen = false">
              <X class="h-4 w-4" />
            </Button>
          </div>

          <div class="space-y-4">
            <div class="space-y-1">
              <p class="px-3 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                {{ t.operations }}
              </p>

              <div v-for="item in operationNav" :key="item.to" class="space-y-1">
                <template v-if="item.children">
                  <button
                    type="button"
                    class="w-full flex items-center justify-between gap-3 rounded-md px-3 py-2 text-sm font-medium transition-colors"
                    :class="isParentActive(item) ? 'bg-secondary text-secondary-foreground' : 'text-muted-foreground hover:bg-muted hover:text-foreground'"
                    @click="toggleMenu(item.to)"
                  >
                    <span class="flex items-center gap-3">
                      <component :is="item.icon" class="h-4 w-4" />
                      <span>{{ item.label }}</span>
                    </span>
                    <ChevronDown
                      class="h-4 w-4 transition-transform duration-200"
                      :class="openMenus[item.to] ? 'rotate-180' : ''"
                    />
                  </button>

                  <div v-show="openMenus[item.to]" class="ml-4 pl-3 border-l border-border space-y-1">
                    <RouterLink
                      v-for="child in item.children"
                      :key="child.to"
                      :to="child.to"
                      class="block rounded-md px-3 py-1.5 text-sm transition-colors"
                      :class="route.path === child.to ? 'bg-primary text-primary-foreground font-medium' : 'text-muted-foreground hover:bg-muted hover:text-foreground'"
                      @click="isMobileMenuOpen = false"
                    >
                      {{ child.label }}
                    </RouterLink>
                  </div>
                </template>

                <RouterLink
                  v-else
                  :to="item.to"
                  class="flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium transition-colors"
                  :class="isParentActive(item) ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-muted hover:text-foreground'"
                  @click="isMobileMenuOpen = false"
                >
                  <component :is="item.icon" class="h-4 w-4" />
                  <span>{{ item.label }}</span>
                </RouterLink>
              </div>
            </div>

            <div class="space-y-1 pt-2 border-t border-border">
              <p class="px-3 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                {{ t.management }}
              </p>
              <RouterLink
                v-for="item in managementNav"
                :key="item.to"
                :to="item.to"
                class="flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium transition-colors"
                :class="isParentActive(item) ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-muted hover:text-foreground'"
                @click="isMobileMenuOpen = false"
              >
                <component :is="item.icon" class="h-4 w-4" />
                <span>{{ item.label }}</span>
              </RouterLink>
            </div>
          </div>
        </div>

        <div class="flex gap-2 pt-4">
          <Button variant="outline" size="sm" class="flex-1 justify-start gap-2" @click="toggleTheme">
            <component :is="isDark ? Sun : Moon" class="h-4 w-4" />
            <span>{{ isDark ? t.lightMode : t.darkMode }}</span>
          </Button>
          <Button variant="outline" size="sm" class="px-2.5 gap-1.5 font-semibold" @click="toggleLocale">
            <Languages class="h-4 w-4" />
            <span>{{ locale.toUpperCase() }}</span>
          </Button>
        </div>
      </aside>
    </div>

    <!-- Sidebar Desktop -->
    <aside class="hidden md:flex w-64 flex-col border-r border-border p-4 justify-between shrink-0">
      <div class="space-y-6">
        <div class="px-2">
          <h2 class="text-base font-bold tracking-tight">Alpha Petshop</h2>
          <p class="text-xs text-muted-foreground">Surabaya • Clinic & Retail</p>
        </div>

        <div class="space-y-4">
          <div class="space-y-1">
            <p class="px-3 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              {{ t.operations }}
            </p>

            <div v-for="item in operationNav" :key="item.to" class="space-y-1">
              <template v-if="item.children">
                <button
                  type="button"
                  class="w-full flex items-center justify-between gap-3 rounded-md px-3 py-2 text-sm font-medium transition-colors"
                  :class="isParentActive(item) ? 'bg-secondary text-secondary-foreground' : 'text-muted-foreground hover:bg-muted hover:text-foreground'"
                  @click="toggleMenu(item.to)"
                >
                  <span class="flex items-center gap-3">
                    <component :is="item.icon" class="h-4 w-4" />
                    <span>{{ item.label }}</span>
                  </span>
                  <ChevronDown
                    class="h-4 w-4 transition-transform duration-200"
                    :class="openMenus[item.to] ? 'rotate-180' : ''"
                  />
                </button>

                <div v-show="openMenus[item.to]" class="ml-4 pl-3 border-l border-border space-y-1">
                  <RouterLink
                    v-for="child in item.children"
                    :key="child.to"
                    :to="child.to"
                    class="block rounded-md px-3 py-1.5 text-sm transition-colors"
                    :class="route.path === child.to ? 'bg-primary text-primary-foreground font-medium' : 'text-muted-foreground hover:bg-muted hover:text-foreground'"
                  >
                    {{ child.label }}
                  </RouterLink>
                </div>
              </template>

              <RouterLink
                v-else
                :to="item.to"
                class="flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium transition-colors"
                :class="isParentActive(item) ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-muted hover:text-foreground'"
              >
                <component :is="item.icon" class="h-4 w-4" />
                <span>{{ item.label }}</span>
              </RouterLink>
            </div>
          </div>

          <div class="space-y-1 pt-2 border-t border-border">
            <p class="px-3 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              {{ t.management }}
            </p>
            <RouterLink
              v-for="item in managementNav"
              :key="item.to"
              :to="item.to"
              class="flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium transition-colors"
              :class="isParentActive(item) ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-muted hover:text-foreground'"
            >
              <component :is="item.icon" class="h-4 w-4" />
              <span>{{ item.label }}</span>
            </RouterLink>
          </div>
        </div>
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
