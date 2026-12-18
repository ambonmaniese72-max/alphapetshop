import { createRouter, createWebHistory } from 'vue-router'

const router = createRouter({
  history: createWebHistory(),
  routes: [
    {
      path: '/',
      name: 'dashboard',
      component: () => import('@/views/HomeView.vue'),
    },
    {
      path: '/clients',
      name: 'clients',
      component: () => import('@/views/ClientsView.vue'),
    },
    {
      path: '/medical',
      name: 'medical',
      component: () => import('@/views/MedicalView.vue'),
    },
    {
      path: '/billing',
      redirect: '/billing/pos',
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
    },
    {
      path: '/finance',
      name: 'finance',
      component: () => import('@/views/FinanceView.vue'),
    },
    {
      path: '/employees',
      name: 'employees',
      component: () => import('@/views/management/EmployeesView.vue'),
    },
  ],
})

export default router
