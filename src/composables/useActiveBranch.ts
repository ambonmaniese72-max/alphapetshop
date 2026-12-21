import { computed, effectScope, ref, watch } from 'vue'
import { BRANCH_OPTIONS, type BranchId } from '@/types/commission'
import { useAuth } from '@/composables/useAuth'

const STORAGE_KEY = 'alpha_active_branch_id'

const isValidBranchId = (val: string | null): val is BranchId =>
  Boolean(val && BRANCH_OPTIONS.some((b) => b.id === val))

const readInitialBranch = (): BranchId => {
  if (typeof window === 'undefined') return 'alpha'
  const saved = window.localStorage.getItem(STORAGE_KEY)
  return isValidBranchId(saved) ? saved : 'alpha'
}

const applyBranch = (id: BranchId) => {
  activeBranchId.value = id
  if (typeof window !== 'undefined') {
    window.localStorage.setItem(STORAGE_KEY, id)
  }
}

const activeBranchId = ref<BranchId>(readInitialBranch())
let syncInitialized = false

function ensureBranchSync() {
  if (syncInitialized) return
  syncInitialized = true

  const scope = effectScope(true)
  scope.run(() => {
    const { profile, allowedBranches, canAccessBranch } = useAuth()

    watch(
      () => [
        profile.value?.id ?? null,
        profile.value?.role ?? null,
        allowedBranches.value.join(','),
      ] as const,
      () => {
        if (!profile.value) return
        if (canAccessBranch(activeBranchId.value)) return

        const preferred = profile.value.branch_id
        if (isValidBranchId(preferred) && canAccessBranch(preferred)) {
          applyBranch(preferred)
          return
        }

        const fallback = BRANCH_OPTIONS.find((b) => canAccessBranch(b.id))
        if (fallback) {
          applyBranch(fallback.id)
        }
      },
      { immediate: true }
    )
  })
}

export function useActiveBranch() {
  const { profile, canAccessBranch } = useAuth()
  ensureBranchSync()

  const activeBranch = computed(
    () =>
      BRANCH_OPTIONS.find((b) => b.id === activeBranchId.value) ?? BRANCH_OPTIONS[0]
  )

  const availableBranches = computed(() => {
    if (!profile.value) return BRANCH_OPTIONS
    return BRANCH_OPTIONS.filter((b) => canAccessBranch(b.id))
  })

  const setBranch = (id: BranchId) => {
    if (!isValidBranchId(id)) return
    if (profile.value && !canAccessBranch(id)) return
    applyBranch(id)
  }

  return {
    branches: BRANCH_OPTIONS,
    availableBranches,
    activeBranchId,
    activeBranch,
    setBranch,
  }
}