<script setup lang="ts">
import { computed, unref, watch } from 'vue'
import { Building2 } from 'lucide-vue-next'
import { useActiveBranch } from '@/composables/useActiveBranch'
import { useAuth } from '@/composables/useAuth'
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
const { profile, canAccessBranch } = useAuth()

const availableBranches = computed(() =>
  unref(branches).filter((b) => canAccessBranch(String(b.id)))
)

const isLocked = computed(() => availableBranches.value.length <= 1)

watch(
  () => [availableBranches.value.map((b) => String(b.id)), String(unref(activeBranchId))] as const,
  ([allowedIds, currentId]) => {
    if (allowedIds.length === 0) return
    if (allowedIds.includes(currentId)) return
    const preferred = profile.value?.branch_id
    const nextId = (preferred && allowedIds.includes(preferred) ? preferred : allowedIds[0]) as BranchId
    setBranch(nextId)
  },
  { immediate: true }
)

const onBranchChange = (event: Event) => {
  const val = (event.target as HTMLSelectElement).value as BranchId
  if (!canAccessBranch(val)) return
  setBranch(val)
}
</script>

<template>
  <select
    v-if="compact"
    :value="activeBranchId"
    :disabled="isLocked"
    aria-label="Pilih outlet"
    class="mt-0.5 h-6 max-w-full rounded border border-input bg-background px-1.5 text-[11px] font-medium text-foreground disabled:opacity-80 disabled:cursor-not-allowed"
    @change="onBranchChange"
  >
    <option v-for="b in availableBranches" :key="b.id" :value="b.id">{{ b.name }}</option>
  </select>

  <div v-else>
    <label class="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground mb-1">
      <Building2 class="h-3.5 w-3.5" />
      <span>Outlet Aktif</span>
    </label>
    <select
      :value="activeBranchId"
      :disabled="isLocked"
      aria-label="Pilih outlet"
      class="w-full h-9 rounded-md border border-input bg-background px-2.5 text-xs font-medium text-foreground focus:outline-none focus:ring-2 focus:ring-ring disabled:opacity-80 disabled:cursor-not-allowed"
      @change="onBranchChange"
    >
      <option v-for="b in availableBranches" :key="b.id" :value="b.id">{{ b.name }}</option>
    </select>
  </div>
</template>