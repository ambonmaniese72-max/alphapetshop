<script setup lang="ts">
import { useRoute } from 'vue-router'
import { ShoppingCart, FileClock, History } from 'lucide-vue-next'

const route = useRoute()

const tabs = [
  { to: '/billing/pos', label: 'POS', icon: ShoppingCart },
  { to: '/billing/drafts', label: 'Draft/DP', icon: FileClock },
  { to: '/billing/history', label: 'Riwayat', icon: History },
]
</script>

<template>
  <div class="inline-flex w-full sm:w-fit rounded-md border border-border p-1 bg-muted/40">
    <RouterLink
      v-for="tab in tabs"
      :key="tab.to"
      :to="tab.to"
      class="flex-1 sm:flex-initial flex items-center justify-center gap-1.5 px-3 py-1.5 text-sm font-medium rounded-sm transition-colors whitespace-nowrap"
      :class="
        route.path === tab.to
          ? 'bg-background text-foreground shadow-sm'
          : 'text-muted-foreground hover:text-foreground'
      "
    >
      <component :is="tab.icon" class="h-4 w-4 shrink-0" />
      <span>{{ tab.label }}</span>
    </RouterLink>
  </div>
</template>