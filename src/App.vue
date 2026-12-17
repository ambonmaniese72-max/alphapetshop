<script setup lang="ts">
import { ref } from 'vue'
import { useRoute } from 'vue-router'
import {
  LayoutDashboard,
  Users,
  Stethoscope,
  ReceiptText,
  Package,
  Wallet,
  Sun,
  Moon,
} from 'lucide-vue-next'
import { Button } from '@/components/ui/button'

const route = useRoute()
const isDark = ref(false)

const toggleTheme = () => {
  isDark.value = !isDark.value
  document.documentElement.classList.toggle('dark', isDark.value)
}

const operationNav = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard },
  { to: '/clients', label: 'Clients & Pets', icon: Users },
  { to: '/medical', label: 'Medical Records', icon: Stethoscope },
  { to: '/billing', label: 'Sales / Billing', icon: ReceiptText },
]

const managementNav = [
  { to: '/products', label: 'Products & Services', icon: Package },
  { to: '/finance', label: 'Finance', icon: Wallet },
]

const mobileNav = [
  { to: '/', label: 'Home', icon: LayoutDashboard },
  { to: '/medical', label: 'Medical', icon: Stethoscope },
  { to: '/billing', label: 'Billing', icon: ReceiptText },
  { to: '/products', label: 'Products', icon: Package },
]
</script>

<template>
  <div class="min-h-screen bg-background text-foreground flex">
    <!-- Sidebar Desktop -->
    <aside class="hidden md:flex w-64 flex-col border-r border-border p-4 justify-between">
      <div class="space-y-6">
        <div class="px-2">
          <h2 class="text-base font-bold tracking-tight">Alpha Petshop</h2>
          <p class="text-xs text-muted-foreground">Surabaya • Clinic & Retail</p>
        </div>

        <div class="space-y-4">
          <div class="space-y-1">
            <p class="px-3 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              Operations
            </p>
            <RouterLink
              v-for="item in operationNav"
              :key="item.to"
              :to="item.to"
              class="flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium transition-colors"
              :class="route.path === item.to ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-muted hover:text-foreground'"
            >
              <component :is="item.icon" class="h-4 w-4" />
              <span>{{ item.label }}</span>
            </RouterLink>
          </div>

          <div class="space-y-1 pt-2 border-t border-border">
            <p class="px-3 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              Management
            </p>
            <RouterLink
              v-for="item in managementNav"
              :key="item.to"
              :to="item.to"
              class="flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium transition-colors"
              :class="route.path === item.to ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-muted hover:text-foreground'"
            >
              <component :is="item.icon" class="h-4 w-4" />
              <span>{{ item.label }}</span>
            </RouterLink>
          </div>
        </div>
      </div>

      <Button variant="outline" size="sm" class="w-full justify-start gap-2" @click="toggleTheme">
        <component :is="isDark ? Sun : Moon" class="h-4 w-4" />
        <span>{{ isDark ? 'Light Mode' : 'Dark Mode' }}</span>
      </Button>
    </aside>

    <!-- Main Content -->
    <main class="flex-1 p-4 md:p-6 pb-20 md:pb-6 overflow-x-hidden">
      <RouterView />
    </main>

    <!-- Bottom Nav Mobile -->
    <nav class="md:hidden fixed bottom-0 left-0 right-0 border-t border-border bg-background flex justify-around py-2 px-1 z-50">
      <RouterLink
        v-for="item in mobileNav"
        :key="item.to"
        :to="item.to"
        class="flex flex-col items-center gap-1 px-3 py-1 rounded-md text-xs"
        :class="route.path === item.to ? 'text-foreground font-semibold' : 'text-muted-foreground'"
      >
        <component :is="item.icon" class="h-5 w-5" />
        <span>{{ item.label }}</span>
      </RouterLink>
    </nav>
  </div>
</template>
