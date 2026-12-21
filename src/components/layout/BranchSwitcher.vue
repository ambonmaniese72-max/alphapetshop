<script setup lang="ts">
import { Building2 } from 'lucide-vue-next'
import { useActiveBranch } from '@/composables/useActiveBranch'
import type { BranchId } from '@/types/commission'

withDefaults(
  defineProps<{
    compact?: boolean
  }>(),
  {
    compact: false,
  }
)

const { branches, activeBranchId, setBranch } = useActiveBranch()

const onBranchChange = (event: Event) => {
  const val = (event.target as HTMLSelectElement).value as BranchId
  setBranch(val)
}
</script>

<template>
  <select
    v-if="compact"
    :value="activeBranchId"
    aria-label="Pilih outlet"
    class="mt-0.5 h-6 max-w-full rounded border border-input bg-background px-1.5 text-[11px] font-medium text-foreground"
    @change="onBranchChange"
  >
    <option v-for="b in branches" :key="b.id" :value="b.id">{{ b.name }}</option>
  </select>

  <div v-else>
    <label class="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground mb-1">
      <Building2 class="h-3.5 w-3.5" />
      <span>Outlet Aktif</span>
    </label>
    <select
      :value="activeBranchId"
      aria-label="Pilih outlet"
      class="w-full h-9 rounded-md border border-input bg-background px-2.5 text-xs font-medium text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
      @change="onBranchChange"
    >
      <option v-for="b in branches" :key="b.id" :value="b.id">{{ b.name }}</option>
    </select>
  </div>
</template>