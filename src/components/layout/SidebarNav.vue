<script setup lang="ts">
import { computed, type Component } from 'vue'
import { useRoute } from 'vue-router'
import {
  Users, Stethoscope, ShoppingCart, BedDouble, Scissors,
  Package, PackagePlus, PackageMinus, Pill, Wrench, ClipboardList,
  Wallet, UserCheck,
} from 'lucide-vue-next'
import { useI18n } from '@/composables/useI18n'
import { useAuth } from '@/composables/useAuth'

interface NavItem {
  to: string
  matchPrefix?: string
  label: string
  hint?: string
  badge?: string
  icon: Component
  roles?: string[]
}

const emit = defineEmits<{ (e: 'navigate'): void }>()
const route = useRoute()
const { locale, t } = useI18n()
const { hasRole } = useAuth()

const isItemActive = (item: NavItem) =>
  item.matchPrefix ? route.path.startsWith(item.matchPrefix) : route.path === item.to

const isLinkActive = (to: string) => {
  const [pathPart, qs] = to.split('?')
  if (route.path !== pathPart) return false
  if (!qs) return true
  const tab = new URLSearchParams(qs).get('tab')
  return !tab || (typeof route.query.tab === 'string' ? route.query.tab : 'retail') === tab
}

const operationNav = computed<NavItem[]>(() => [
  {
    to: '/billing/pos',
    matchPrefix: '/billing',
    label: t.value.billing,
    hint: locale.value === 'en' ? 'Checkout, drafts/DP & history' : 'Kasir, draft/DP, riwayat & absen',
    icon: ShoppingCart,
  },
  { to: '/medical', label: t.value.medical, hint: locale.value === 'en' ? 'Vet visits & clinic meds' : 'Kunjungan dokter & obat', icon: Stethoscope },
  { to: '/grooming', label: t.value.grooming, badge: locale.value === 'en' ? 'Soon' : 'Segera', icon: Scissors },
  { to: '/hotel', label: t.value.hotel, badge: locale.value === 'en' ? 'Soon' : 'Segera', icon: BedDouble },
  { to: '/clients', label: t.value.clients, icon: Users },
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
      <RouterLink
        v-for="item in operationNav" :key="item.to" :to="item.to"
        class="flex items-start justify-between gap-2 rounded-md px-3 py-2 text-sm font-medium transition-colors"
        :class="isItemActive(item) ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-muted hover:text-foreground'"
        @click="emit('navigate')"
      >
        <div class="flex items-start gap-2.5 min-w-0">
          <component :is="item.icon" class="h-4 w-4 mt-0.5 shrink-0" />
          <div class="min-w-0 leading-tight">
            <p class="truncate">{{ item.label }}</p>
            <p
              v-if="item.hint"
              class="text-[11px] font-normal truncate mt-0.5"
              :class="isItemActive(item) ? 'text-primary-foreground/80' : 'text-muted-foreground/80'"
            >
              {{ item.hint }}
            </p>
          </div>
        </div>
        <span
          v-if="item.badge"
          class="text-[10px] font-medium px-1.5 py-0.5 rounded shrink-0"
          :class="isItemActive(item) ? 'bg-primary-foreground/20 text-primary-foreground' : 'bg-muted text-muted-foreground'"
        >
          {{ item.badge }}
        </span>
      </RouterLink>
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
        :class="isItemActive(item) ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-muted hover:text-foreground'"
        @click="emit('navigate')"
      >
        <component :is="item.icon" class="h-4 w-4" /><span>{{ item.label }}</span>
      </RouterLink>
    </div>
  </div>
</template>