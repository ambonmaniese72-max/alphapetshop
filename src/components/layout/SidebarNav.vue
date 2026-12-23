<script setup lang="ts">
import { ref, computed, watch, type Component } from 'vue'
import { useRoute } from 'vue-router'
import {
  LayoutDashboard, Users, Stethoscope, ReceiptText, ShoppingCart,
  FileClock, History, Package, PackagePlus, PackageMinus, Pill, Wrench, ClipboardList,
  Wallet, UserCheck, ChevronDown,
} from 'lucide-vue-next'
import { useI18n } from '@/composables/useI18n'
import { useAuth } from '@/composables/useAuth'

interface NavChild { to: string; label: string; hint?: string; icon?: Component }
interface NavItem { to: string; label: string; hint?: string; icon: Component; roles?: string[]; children?: NavChild[] }

const emit = defineEmits<{ (e: 'navigate'): void }>()
const route = useRoute()
const { locale, t } = useI18n()
const { hasRole } = useAuth()

const openMenus = ref<Record<string, boolean>>({ '/billing': true })
watch(() => route.path, (p) => { if (p.startsWith('/billing')) openMenus.value['/billing'] = true })

const toggleMenu = (key: string) => { openMenus.value[key] = !openMenus.value[key] }
const isParentActive = (item: NavItem) => item.children ? route.path.startsWith(item.to) : route.path === item.to
const isLinkActive = (to: string) => {
  const [pathPart, qs] = to.split('?')
  if (route.path !== pathPart) return false
  if (!qs) return true
  const tab = new URLSearchParams(qs).get('tab')
  return !tab || (typeof route.query.tab === 'string' ? route.query.tab : 'retail') === tab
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
      { to: '/billing/pos', label: t.value.billingPos, hint: locale.value === 'en' ? 'Retail & services' : 'Kasir, retail & jasa', icon: ShoppingCart },
      { to: '/billing/drafts', label: t.value.billingDrafts, hint: locale.value === 'en' ? 'Pending clinic bills' : 'Tagihan transaksi klinik', icon: FileClock },
      { to: '/billing/history', label: t.value.billingHistory, hint: locale.value === 'en' ? 'Paid & void invoices' : 'Riwayat invoice', icon: History },
    ],
  },
])

const inventoryNav = computed<NavItem[]>(() => [
  { to: '/products?tab=retail', label: locale.value === 'en' ? 'Retail Stock' : 'Produk Retail', hint: locale.value === 'en' ? 'Stock, SKU & barcode' : 'Stok, SKU & barcode', icon: Package },
  { to: '/products?tab=medicine', label: locale.value === 'en' ? 'Clinic Medicines' : 'Obat Klinik', hint: locale.value === 'en' ? 'Stock & medicine price' : 'Stok & harga obat', icon: Pill },
  { to: '/products?tab=service', label: locale.value === 'en' ? 'Services' : 'Jasa & Layanan', hint: locale.value === 'en' ? 'Grooming & clinic fees' : 'Grooming & tarif jasa', icon: Wrench },
  { to: '/inventory/purchases', label: locale.value === 'en' ? 'Purchase Invoices' : 'Faktur Pembelian', hint: locale.value === 'en' ? 'Supplier stock in' : 'Barang masuk supplier', icon: PackagePlus },
  { to: '/inventory/waste', label: locale.value === 'en' ? 'Stock Waste' : 'Stok Terbuang', hint: locale.value === 'en' ? 'Damaged & expired' : 'Rusak, pecah & expired', icon: PackageMinus },
  { to: '/products?tab=history', label: locale.value === 'en' ? 'Stock Opname' : 'Riwayat Opname', hint: locale.value === 'en' ? 'Count sessions & log' : 'Hitung fisik & log stok', icon: ClipboardList },
])

const managementNav = computed<NavItem[]>(() => [
  { to: '/finance', label: t.value.finance, icon: Wallet, roles: ['admin', 'owner', 'manager'] },
  { to: '/employees', label: locale.value === 'en' ? 'Staff & Attendance' : 'Karyawan & Absensi', icon: UserCheck, roles: ['admin', 'owner'] },
].filter((i) => hasRole(i.roles)))
</script>

<template>
  <div class="space-y-4">
    <div class="space-y-1">
      <p class="px-3 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">{{ t.operations }}</p>
      <div v-for="item in operationNav" :key="item.to" class="space-y-1">
        <template v-if="item.children">
          <button
            type="button"
            class="w-full flex items-center justify-between gap-3 rounded-md px-3 py-2 text-sm font-medium transition-colors"
            :class="isParentActive(item) ? 'bg-secondary text-secondary-foreground' : 'text-muted-foreground hover:bg-muted hover:text-foreground'"
            @click="toggleMenu(item.to)"
          >
            <span class="flex items-center gap-3"><component :is="item.icon" class="h-4 w-4" /><span>{{ item.label }}</span></span>
            <ChevronDown class="h-4 w-4 transition-transform duration-200" :class="openMenus[item.to] ? 'rotate-180' : ''" />
          </button>
          <div v-show="openMenus[item.to]" class="ml-4 pl-2.5 border-l border-border space-y-1 py-0.5">
            <RouterLink
              v-for="child in item.children" :key="child.to" :to="child.to"
              class="flex items-start gap-2.5 rounded-md px-2.5 py-2 text-sm transition-colors"
              :class="route.path === child.to ? 'bg-primary text-primary-foreground font-medium' : 'text-muted-foreground hover:bg-muted hover:text-foreground'"
              @click="emit('navigate')"
            >
              <component v-if="child.icon" :is="child.icon" class="h-4 w-4 mt-0.5 shrink-0" />
              <div class="min-w-0 leading-tight">
                <p class="truncate">{{ child.label }}</p>
                <p v-if="child.hint" class="text-[11px] truncate mt-0.5" :class="route.path === child.to ? 'text-primary-foreground/80' : 'text-muted-foreground/80'">{{ child.hint }}</p>
              </div>
            </RouterLink>
          </div>
        </template>
        <RouterLink
          v-else :to="item.to"
          class="flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium transition-colors"
          :class="isParentActive(item) ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-muted hover:text-foreground'"
          @click="emit('navigate')"
        >
          <component :is="item.icon" class="h-4 w-4" /><span>{{ item.label }}</span>
        </RouterLink>
      </div>
    </div>

    <div class="space-y-1 pt-2 border-t border-border">
      <p class="px-3 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
        {{ locale === 'en' ? 'Inventory & Catalog' : 'Inventory & Katalog' }}
      </p>
      <RouterLink
        v-for="item in inventoryNav" :key="item.to" :to="item.to"
        class="flex items-start gap-2.5 rounded-md px-3 py-2 text-sm transition-colors"
        :class="isLinkActive(item.to) ? 'bg-primary text-primary-foreground font-medium' : 'text-muted-foreground hover:bg-muted hover:text-foreground'"
        @click="emit('navigate')"
      >
        <component :is="item.icon" class="h-4 w-4 mt-0.5 shrink-0" />
        <div class="min-w-0 leading-tight">
          <p class="truncate">{{ item.label }}</p>
          <p v-if="item.hint" class="text-[11px] truncate mt-0.5" :class="isLinkActive(item.to) ? 'text-primary-foreground/80' : 'text-muted-foreground/80'">{{ item.hint }}</p>
        </div>
      </RouterLink>
    </div>

    <div v-if="managementNav.length > 0" class="space-y-1 pt-2 border-t border-border">
      <p class="px-3 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">{{ t.management }}</p>
      <RouterLink
        v-for="item in managementNav" :key="item.to" :to="item.to"
        class="flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium transition-colors"
        :class="isParentActive(item) ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-muted hover:text-foreground'"
        @click="emit('navigate')"
      >
        <component :is="item.icon" class="h-4 w-4" /><span>{{ item.label }}</span>
      </RouterLink>
    </div>
  </div>
</template>