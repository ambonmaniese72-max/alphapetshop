import { computed, ref } from 'vue'
import { BRANCH_OPTIONS, type BranchId } from '@/types/commission'

const STORAGE_KEY = 'alpha_active_branch_id'

const isValidBranchId = (val: string | null): val is BranchId =>
  Boolean(val && BRANCH_OPTIONS.some((b) => b.id === val))

const readInitialBranch = (): BranchId => {
  if (typeof window === 'undefined') return 'alpha'
  const saved = window.localStorage.getItem(STORAGE_KEY)
  return isValidBranchId(saved) ? saved : 'alpha'
}

const activeBranchId = ref<BranchId>(readInitialBranch())

export function useActiveBranch() {
  const activeBranch = computed(
    () =>
      BRANCH_OPTIONS.find((b) => b.id === activeBranchId.value) ?? BRANCH_OPTIONS[0]
  )

  const setBranch = (id: BranchId) => {
    if (!isValidBranchId(id)) return
    activeBranchId.value = id
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(STORAGE_KEY, id)
    }
  }

  return {
    branches: BRANCH_OPTIONS,
    activeBranchId,
    activeBranch,
    setBranch,
  }
}