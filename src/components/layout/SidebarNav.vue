<script setup lang="ts">
import { ref, computed, watch, type Component } from 'vue'
import { useRoute } from 'vue-router'
import {
  Users, Stethoscope, ReceiptText, ShoppingCart,
  FileClock, History, BedDouble, Scissors,
  Package, PackagePlus, PackageMinus, Pill, Wrench, ClipboardList,
  Wallet, UserCheck, ChevronDown,
} from 'lucide-vue-next'
import { useI18n } from '@/composables/useI18n'
import { useAuth } from '@/composables/useAuth'

interface NavChild {
  to: string
  label: string
  hint?: string
  icon?: Component
}

interface NavItem {
  to: string
  matchPrefix?: string
  label: string
  hint?: string
  badge?: string
  icon: Component
  roles?: string[]
  children?: NavChild[]
}

const emit = defineEmits<{ (e: 'navigate'): void }>()
const route = useRoute()
const { locale, t } = useI18n()
const { hasRole } = useAuth()

const openMenus = ref<Record<string, boolean>>({
  '/billing': route.path.startsWith('/billing'),
  '/medical': route.path.startsWith('/medical'),
  inventory: route.path.startsWith('/products') || route.path.startsWith('/inventory'),
  management: route.path.startsWith('/finance') || route.path.startsWith('/employees'),
})

if (
  !openMenus.value['/billing'] &&
  !openMenus.value['/medical'] &&
  !openMenus.value.inventory &&
  !openMenus.value.management
) {
  openMenus.value['/billing'] = true
}

watch(
  () => route.path,
  (p) => {
    if (p.startsWith('/billing')) openMenus.value['/billing'] = true
    if (p.startsWith('/medical')) openMenus.value['/medical'] = true
    if (p.startsWith('/products') || p.startsWith('/inventory')) openMenus.value.inventory = true
    if (p.startsWith('/finance') || p.startsWith('/employees')) openMenus.value.management = true
  }
)

const toggleMenu = (key: string) => {
  openMenus.value[key] = !openMenus.value[key]
}

const isLinkActive = (to: string) => {
  const [pathPart, qs] = to.split('?')
  if (pathPart === '/medical/exam') {
    return route.path === '/medical/exam' || route.path.startsWith('/medical/exam/')
  }
  if (route.path !== pathPart) return false
  if (!qs) return true
  const tab = new URLSearchParams(qs).get('tab')
  return !tab || (typeof route.query.tab === 'string' ? route.query.tab : 'retail') === tab
}

const isItemActive = (item: NavItem) =>
  item.matchPrefix
    ? route.path.startsWith(item.matchPrefix)
    : item.children
      ? item.children.some((c) => isLinkActive(c.to))
      : route.path === item.to

const operationNav = computed<NavItem[]>(() => [
  {
    to: '/billing',
    matchPrefix: '/billing',
    label: t.value.billing,
    icon: ReceiptText,
    children: [
      { to: '/billing/pos', label: t.value.billingPos, hint: locale.value === 'en' ? 'Checkout, retail & attendance' : 'Kasir, retail, jasa & absen', icon: ShoppingCart },
      { to: '/billing/drafts', label: t.value.billingDrafts, hint: locale.value === 'en' ? 'Pending drafts & DP' : 'Tagihan klinik & DP', icon: FileClock },
      { to: '/billing/history', label: t.value.billingHistory, hint: locale.value === 'en' ? 'Paid & void invoices' : 'Riwayat invoice', icon: History },
    ],
  },
  {
    to: '/medical',
    matchPrefix: '/medical',
    label: t.value.medical,
    icon: Stethoscope,
    children: [
      { to: '/medical/queue', label: t.value.medicalQueue, hint: locale.value === 'en' ? 'Triage & clinic queue' : 'Triage & antrean dokter', icon: ClipboardList },
      { to: '/medical/exam', label: t.value.medicalExam, hint: locale.value === 'en' ? 'Vitals, SOAP & Rx' : 'Vitals, SOAP & resep', icon: Stethoscope },
      { to: '/medical/history', label: t.value.medicalHistory, hint: locale.value === 'en' ? 'Cross-branch EMR log' : 'Riwayat medis lintas cabang', icon: History },
    ],
  },
  { to: '/grooming', label: t.value.grooming, badge: locale.value === 'en' ? 'Soon' : 'Segera', icon: Scissors },
  { to: '/hotel', label: t.value.hotel, badge: locale.value === 'en' ? 'Soon' : 'Segera', icon: BedDouble },
  { to: '/clients', label: t.value.clients, icon: Users },
])

const inventoryNav = computed<NavChild[]>(() => [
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

const isInventoryActive = computed(() => inventoryNav.value.some((i) => isLinkActive(i.to)))
const isManagementActive = computed(() => managementNav.value.some((i) => isItemActive(i)))
</script>

<template>
  <div class="space-y-4">
    <!-- Operasional -->
    <div class="space-y-1">
      <p class="px-3 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">{{ t.operations }}</p>
      <div v-for="item in operationNav" :key="item.to" class="space-y-1">
        <template v-if="item.children">
          <button
            type="button"
            class="w-full flex items-center justify-between gap-3 rounded-md px-3 py-2 text-sm font-medium transition-colors"
            :class="isItemActive(item) ? 'bg-secondary text-secondary-foreground' : 'text-muted-foreground hover:bg-muted hover:text-foreground'"
            @click="toggleMenu(item.to)"
          >
            <span class="flex items-center gap-2.5"><component :is="item.icon" class="h-4 w-4 shrink-0" /><span>{{ item.label }}</span></span>
            <ChevronDown class="h-4 w-4 transition-transform duration-200" :class="openMenus[item.to] ? 'rotate-180' : ''" />
          </button>
          <div v-show="openMenus[item.to]" class="ml-4 pl-2.5 border-l border-border space-y-1 py-0.5">
            <RouterLink
              v-for="child in item.children" :key="child.to" :to="child.to"
              class="flex items-start gap-2.5 rounded-md px-2.5 py-2 text-sm transition-colors"
              :class="isLinkActive(child.to) ? 'bg-primary text-primary-foreground font-medium' : 'text-muted-foreground hover:bg-muted hover:text-foreground'"
              @click="emit('navigate')"
            >
              <component v-if="child.icon" :is="child.icon" class="h-4 w-4 mt-0.5 shrink-0" />
              <div class="min-w-0 leading-tight">
                <p class="truncate">{{ child.label }}</p>
                <p v-if="child.hint" class="text-[11px] truncate mt-0.5" :class="isLinkActive(child.to) ? 'text-primary-foreground/80' : 'text-muted-foreground/80'">{{ child.hint }}</p>
              </div>
            </RouterLink>
          </div>
        </template>
        <RouterLink
          v-else :to="item.to"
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
    </div>

    <!-- Inventory & Katalog (Dropdown) -->
    <div class="space-y-1 pt-2 border-t border-border">
      <button
        type="button"
        class="w-full flex items-center justify-between gap-2 rounded-md px-3 py-1.5 text-[11px] font-semibold uppercase tracking-wider transition-colors"
        :class="isInventoryActive ? 'text-foreground' : 'text-muted-foreground hover:text-foreground'"
        @click="toggleMenu('inventory')"
      >
        <span>{{ locale === 'en' ? 'Inventory & Catalog' : 'Inventory & Katalog' }}</span>
        <ChevronDown class="h-3.5 w-3.5 transition-transform duration-200" :class="openMenus.inventory ? 'rotate-180' : ''" />
      </button>
      <div v-show="openMenus.inventory" class="space-y-1">
        <RouterLink
          v-for="item in inventoryNav" :key="item.to" :to="item.to"
          class="flex items-start gap-2.5 rounded-md px-3 py-2 text-sm transition-colors"
          :class="isLinkActive(item.to) ? 'bg-primary text-primary-foreground font-medium' : 'text-muted-foreground hover:bg-muted hover:text-foreground'"
          @click="emit('navigate')"
        >
          <component v-if="item.icon" :is="item.icon" class="h-4 w-4 mt-0.5 shrink-0" />
          <div class="min-w-0 leading-tight">
            <p class="truncate">{{ item.label }}</p>
            <p v-if="item.hint" class="text-[11px] truncate mt-0.5" :class="isLinkActive(item.to) ? 'text-primary-foreground/80' : 'text-muted-foreground/80'">{{ item.hint }}</p>
          </div>
        </RouterLink>
      </div>
    </div>

    <!-- Manajemen (Dropdown, terpisah sesuai role) -->
    <div v-if="managementNav.length > 0" class="space-y-1 pt-2 border-t border-border">
      <button
        type="button"
        class="w-full flex items-center justify-between gap-2 rounded-md px-3 py-1.5 text-[11px] font-semibold uppercase tracking-wider transition-colors"
        :class="isManagementActive ? 'text-foreground' : 'text-muted-foreground hover:text-foreground'"
        @click="toggleMenu('management')"
      >
        <span>{{ t.management }}</span>
        <ChevronDown class="h-3.5 w-3.5 transition-transform duration-200" :class="openMenus.management ? 'rotate-180' : ''" />
      </button>
      <div v-show="openMenus.management" class="space-y-1">
        <RouterLink
          v-for="item in managementNav" :key="item.to" :to="item.to"
          class="flex items-center gap-2.5 rounded-md px-3 py-2 text-sm font-medium transition-colors"
          :class="isItemActive(item) ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-muted hover:text-foreground'"
          @click="emit('navigate')"
        >
          <component :is="item.icon" class="h-4 w-4 shrink-0" /><span>{{ item.label }}</span>
        </RouterLink>
      </div>
    </div>
  </div>
</template>