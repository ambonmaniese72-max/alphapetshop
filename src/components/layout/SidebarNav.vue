<script setup lang="ts">
import { ref, computed, watch, type Component } from 'vue'
import { useRoute } from 'vue-router'
import {
  LayoutDashboard,
  Users,
  Stethoscope,
  ReceiptText,
  Package,
  Wallet,
  UserCheck,
  ChevronDown,
} from 'lucide-vue-next'
import { useI18n } from '@/composables/useI18n'

interface NavChild {
  to: string
  label: string
}

interface NavItem {
  to: string
  label: string
  icon: Component
  children?: NavChild[]
}

const emit = defineEmits<{
  (e: 'navigate'): void
}>()

const route = useRoute()
const { locale, t } = useI18n()

const openMenus = ref<Record<string, boolean>>({
  '/billing': route.path.startsWith('/billing'),
})

watch(
  () => route.path,
  (path) => {
    if (path.startsWith('/billing')) openMenus.value['/billing'] = true
  }
)

const toggleMenu = (key: string) => {
  openMenus.value[key] = !openMenus.value[key]
}

const isParentActive = (item: NavItem) => {
  if (item.children) return route.path.startsWith(item.to)
  return route.path === item.to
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
</script>

<template>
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
              @click="emit('navigate')"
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
          @click="emit('navigate')"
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
        @click="emit('navigate')"
      >
        <component :is="item.icon" class="h-4 w-4" />
        <span>{{ item.label }}</span>
      </RouterLink>
    </div>
  </div>
</template>