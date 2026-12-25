<script setup lang="ts">
import { computed } from 'vue'
import { useRoute } from 'vue-router'
import { ClipboardList, Stethoscope, History } from 'lucide-vue-next'
import { useI18n } from '@/composables/useI18n'

const route = useRoute()
const { t } = useI18n()

const tabs = computed(() => [
  { to: '/medical/queue', match: '/medical/queue', label: t.value.medicalQueue, icon: ClipboardList },
  { to: '/medical/exam', match: '/medical/exam', label: t.value.medicalExam, icon: Stethoscope },
  { to: '/medical/history', match: '/medical/history', label: t.value.medicalHistory, icon: History },
])

const isActive = (prefix: string) => route.path === prefix || route.path.startsWith(`${prefix}/`)
</script>

<template>
  <div class="inline-flex w-full sm:w-fit rounded-md border border-border p-1 bg-muted/40 overflow-x-auto">
    <RouterLink
      v-for="tab in tabs"
      :key="tab.to"
      :to="tab.to"
      class="flex-1 sm:flex-initial flex items-center justify-center gap-1.5 px-3 py-1.5 text-sm font-medium rounded-sm transition-colors whitespace-nowrap"
      :class="
        isActive(tab.match)
          ? 'bg-background text-foreground shadow-sm'
          : 'text-muted-foreground hover:text-foreground'
      "
    >
      <component :is="tab.icon" class="h-4 w-4 shrink-0" />
      <span>{{ tab.label }}</span>
    </RouterLink>
  </div>
</template>
