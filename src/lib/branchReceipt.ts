import { BRANCH_OPTIONS, type BranchId } from '@/types/commission'
import { useActiveBranch } from '@/composables/useActiveBranch'

export interface BranchReceiptHeader {
  id: BranchId
  name: string
  title: string
  addressLine: string
  phoneLine: string
  logoUrl?: string
  stripBlackBg?: boolean
}

const BRANCH_RECEIPT_META: Record<BranchId, Omit<BranchReceiptHeader, 'id'>> = {
  alpha: {
    name: 'Alpha Petshop',
    title: 'ALPHA PETSHOP',
    addressLine: 'Jl. Raya Dukuh Kupang Barat 21, Surabaya',
    phoneLine: 'WA 0851-7231-5621',
    logoUrl: '/logos/alpha.png',
  },
  'pawfect-km': {
    name: 'Pawfect Kampung Malang',
    title: 'PAWFECT KAMPUNG MALANG',
    addressLine: 'Surabaya',
    phoneLine: '',
    logoUrl: '/logos/pawfect.jpg',
    stripBlackBg: true,
  },
  'pawfect-bu': {
    name: 'Pawfect Banyu Urip',
    title: 'PAWFECT BANYU URIP',
    addressLine: 'Surabaya',
    phoneLine: '',
    logoUrl: '/logos/pawfect.jpg',
    stripBlackBg: true,
  },
}

export const getBranchReceiptHeader = (branchId?: string | null): BranchReceiptHeader => {
  let resolvedId: BranchId = 'alpha'
  if (branchId && BRANCH_OPTIONS.some((b) => b.id === branchId)) {
    resolvedId = branchId as BranchId
  } else {
    try {
      const { activeBranchId } = useActiveBranch()
      if (activeBranchId?.value && BRANCH_OPTIONS.some((b) => b.id === activeBranchId.value)) {
        resolvedId = activeBranchId.value as BranchId
      }
    } catch {
      resolvedId = 'alpha'
    }
  }
  const meta = BRANCH_RECEIPT_META[resolvedId] ?? BRANCH_RECEIPT_META.alpha
  return {
    id: resolvedId,
    ...meta,
  }
}