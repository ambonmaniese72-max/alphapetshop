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
    medical: 'RME Vet',
    medicalQueue: 'Antrean Klinik',
    medicalExam: 'Pemeriksaan (SOAP)',
    medicalHistory: 'Riwayat RME',
    grooming: 'Grooming',
    hotel: 'Pet Hotel',
    billing: 'POS / Kasir',
    billingPos: 'Kasir (POS)',
    billingDrafts: 'Draft / DP',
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
    medical: 'RME Vet',
    medicalQueue: 'Clinic Queue',
    medicalExam: 'Exam (SOAP)',
    medicalHistory: 'Medical History',
    grooming: 'Grooming',
    hotel: 'Pet Hotel',
    billing: 'POS / Cashier',
    billingPos: 'Point of Sale (POS)',
    billingDrafts: 'Drafts / DP',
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