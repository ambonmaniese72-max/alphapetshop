import { createRouter, createWebHistory, type RouteRecordRaw } from 'vue-router'
import { useAuth } from '@/composables/useAuth'

declare module 'vue-router' {
  interface RouteMeta {
    requiresAuth?: boolean
    guestOnly?: boolean
    roles?: string[]
    featureTitle?: string
    featureDesc?: string
  }
}

const routes: RouteRecordRaw[] = [
  {
    path: '/login',
    name: 'login',
    component: () => import('@/views/LoginView.vue'),
    meta: { guestOnly: true },
  },
  {
    path: '/',
    redirect: '/billing/pos',
    meta: { requiresAuth: true },
  },
  {
    path: '/clients',
    name: 'clients',
    component: () => import('@/views/ClientsView.vue'),
    meta: { requiresAuth: true },
  },
  {
    path: '/medical',
    redirect: '/medical/queue',
    meta: { requiresAuth: true },
    children: [
      {
        path: 'queue',
        name: 'medical-queue',
        component: () => import('@/views/medical/MedicalQueueView.vue'),
      },
      {
        path: 'exam/:visitId?',
        name: 'medical-exam',
        component: () => import('@/views/medical/MedicalExamView.vue'),
      },
      {
        path: 'history',
        name: 'medical-history',
        component: () => import('@/views/medical/MedicalHistoryView.vue'),
      },
    ],
  },
  {
    path: '/grooming',
    name: 'grooming',
    component: () => import('@/views/ComingSoonView.vue'),
    meta: {
      requiresAuth: true,
      featureTitle: 'Grooming',
      featureDesc:
        'Antrean mandi/cukur, status progres groomer, komisi, dan kirim tagihan ke POS akan dibangun setelah POS dan RME Vet beres.',
    },
  },
  {
    path: '/hotel',
    name: 'hotel',
    component: () => import('@/views/ComingSoonView.vue'),
    meta: {
      requiresAuth: true,
      featureTitle: 'Pet Hotel',
      featureDesc:
        'Check-in/out kandang, durasi menginap, DP/pelunasan, dan kirim tagihan ke POS akan dibangun setelah POS, RME Vet, dan Grooming beres.',
    },
  },
  {
    path: '/billing',
    redirect: '/billing/pos',
    meta: { requiresAuth: true },
    children: [
      {
        path: 'pos',
        name: 'billing-pos',
        component: () => import('@/views/billing/BillingPosView.vue'),
      },
      {
        path: 'drafts',
        name: 'billing-drafts',
        component: () => import('@/views/billing/BillingDraftsView.vue'),
      },
      {
        path: 'history',
        name: 'billing-history',
        component: () => import('@/views/billing/BillingHistoryView.vue'),
      },
    ],
  },
  {
    path: '/products',
    name: 'products',
    component: () => import('@/views/ProductsView.vue'),
    meta: { requiresAuth: true },
  },
  {
    path: '/inventory',
    redirect: '/products?tab=retail',
    meta: { requiresAuth: true },
    children: [
      {
        path: 'purchases',
        name: 'inventory-purchases',
        component: () => import('@/views/inventory/PurchaseInvoicesView.vue'),
      },
      {
        path: 'waste',
        name: 'inventory-waste',
        component: () => import('@/views/inventory/StockWasteView.vue'),
      },
    ],
  },
  {
    path: '/finance',
    name: 'finance',
    component: () => import('@/views/FinanceView.vue'),
    meta: { requiresAuth: true, roles: ['admin', 'owner', 'manager'] },
  },
  {
    path: '/employees',
    name: 'employees',
    component: () => import('@/views/management/EmployeesView.vue'),
    meta: { requiresAuth: true, roles: ['admin', 'owner'] },
  },
]

const router = createRouter({
  history: createWebHistory(),
  routes,
})

router.beforeEach(async (to) => {
  const { initAuth, isAuthenticated, isActiveStaff, hasRole } = useAuth()
  await initAuth()

  const loggedInStaff = isAuthenticated.value && isActiveStaff.value
  const needsAuth = to.matched.some((record) => record.meta.requiresAuth)
  const isGuestOnly = to.matched.some((record) => record.meta.guestOnly)

  if (isGuestOnly && loggedInStaff) {
    return { path: '/billing/pos' }
  }

  if (needsAuth && !loggedInStaff) {
    return to.fullPath === '/' || to.fullPath === '/billing/pos'
      ? { path: '/login' }
      : { path: '/login', query: { redirect: to.fullPath } }
  }

  if (needsAuth && !hasRole(to.meta.roles)) {
    return { path: '/billing/pos' }
  }

  return true
})

export default router