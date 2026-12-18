import { ref, computed } from 'vue'

export type Locale = 'id' | 'en'

const saved = (typeof localStorage !== 'undefined' ? localStorage.getItem('app-locale') : null) as Locale | null
const locale = ref<Locale>(saved === 'en' ? 'en' : 'id')

const messages = {
  id: {
    operations: 'Operasional',
    management: 'Manajemen',
    dashboard: 'Dashboard',
    clients: 'Klien & Hewan',
    medical: 'Rekam Medis',
    billing: 'Penjualan / Kasir',
    billingPos: 'Kasir (POS)',
    billingDrafts: 'Tagihan Klinik',
    billingHistory: 'Riwayat Transaksi',
    products: 'Produk & Jasa',
    finance: 'Keuangan',
    lightMode: 'Mode Terang',
    darkMode: 'Mode Gelap',
  },
  en: {
    operations: 'Operations',
    management: 'Management',
    dashboard: 'Dashboard',
    clients: 'Clients & Pets',
    medical: 'Medical Records',
    billing: 'Sales / Billing',
    billingPos: 'Point of Sale (POS)',
    billingDrafts: 'Clinic Drafts',
    billingHistory: 'Transaction History',
    products: 'Products & Services',
    finance: 'Finance',
    lightMode: 'Light Mode',
    darkMode: 'Dark Mode',
  },
} as const

export function useI18n() {
  const setLocale = (next: Locale) => {
    locale.value = next
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem('app-locale', next)
    }
  }

  const toggleLocale = () => {
    setLocale(locale.value === 'id' ? 'en' : 'id')
  }

  const t = computed(() => messages[locale.value])

  return {
    locale,
    setLocale,
    toggleLocale,
    t,
  }
}
