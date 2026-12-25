import { computed, onMounted, ref, watch } from 'vue'
import { supabase } from '@/lib/supabase'
import { cachedFetch, getCached, invalidateCache } from '@/lib/globalCache'
import { useActiveBranch } from '@/composables/useActiveBranch'
import type { MedicalVisitRow } from '@/types/medical'

export interface HistoryVetOption {
  id: string
  name: string
  role: string
  branch_id: string
}

const VET_ROLES = new Set(['doctor', 'dokter', 'admin', 'owner'])

const getDateOffset = (daysAgo: number): string => {
  const d = new Date()
  d.setDate(d.getDate() - daysAgo)
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

interface HistoryCachePayload {
  visits: MedicalVisitRow[]
  vets: HistoryVetOption[]
}

export function useMedicalHistory() {
  const { activeBranchId, branches } = useActiveBranch()
  let fetchSeq = 0

  const searchQuery = ref('')
  const branchFilter = ref<'all' | string>('all')
  const vetFilter = ref<'all' | string>('all')
  const dateFrom = ref(getDateOffset(30))
  const dateTo = ref(getDateOffset(0))

  const loading = ref(false)
  const errorMsg = ref('')
  const visits = ref<MedicalVisitRow[]>([])
  const vets = ref<HistoryVetOption[]>([])

  const cacheKeyFor = () =>
    `medical:history:${branchFilter.value}:${dateFrom.value}_${dateTo.value}`

  const filteredVisits = computed(() => {
    const q = searchQuery.value.trim().toLowerCase()
    return visits.value.filter((v) => {
      if (vetFilter.value !== 'all' && v.vet_staff_id !== vetFilter.value) return false
      if (!q) return true
      const petName = v.pets?.name?.toLowerCase() ?? ''
      const ownerName = v.pets?.owners?.name?.toLowerCase() ?? ''
      const chip = v.pets?.microchip_no?.toLowerCase() ?? ''
      const code = v.visit_number?.toLowerCase() ?? ''
      const dx = v.diagnosis?.toLowerCase() ?? ''
      return (
        petName.includes(q) ||
        ownerName.includes(q) ||
        chip.includes(q) ||
        code.includes(q) ||
        dx.includes(q)
      )
    })
  })

  const vetMap = computed(() => {
    const map = new Map<string, string>()
    for (const v of vets.value) map.set(v.id, v.name)
    return map
  })

  const getVetName = (id: string | null | undefined) => (id ? vetMap.value.get(id) ?? '-' : '-')

  const isForeignBranch = (branchId: string) => branchId !== activeBranchId.value

  const getBranchLabel = (branchId: string) =>
    branches.find((b) => b.id === branchId)?.name ?? branchId.toUpperCase()

  const applyData = (data: HistoryCachePayload) => {
    visits.value = data.visits
    vets.value = data.vets
  }

  const fetchAll = async (force = false) => {
    const seq = ++fetchSeq
    const key = cacheKeyFor()
    const bFilter = branchFilter.value
    const from = dateFrom.value
    const to = dateTo.value
    const startIso = `${from}T00:00:00.000+07:00`
    const endIso = `${to}T23:59:59.999+07:00`

    const hasCache = !force && Boolean(getCached<HistoryCachePayload>(key))
    if (!hasCache) loading.value = true
    errorMsg.value = ''

    try {
      const data = await cachedFetch<HistoryCachePayload>(
        key,
        async () => {
          let visitQuery = supabase
            .from('medical_visits')
            .select('*, pets(*, owners(id, branch_id, name, phone_wa))')
            .gte('check_in_at', startIso)
            .lte('check_in_at', endIso)
            .order('check_in_at', { ascending: false })
            .limit(300)

          if (bFilter !== 'all') {
            visitQuery = visitQuery.eq('branch_id', bFilter)
          }

          const [vRes, eRes] = await Promise.all([
            visitQuery,
            supabase
              .from('employees')
              .select('id, name, role, branch_id')
              .eq('is_active', true)
              .order('name', { ascending: true }),
          ])

          if (vRes.error) throw vRes.error
          if (eRes.error) throw eRes.error

          const vetList = ((eRes.data ?? []) as HistoryVetOption[]).filter((e) =>
            VET_ROLES.has(String(e.role || '').trim().toLowerCase())
          )

          return {
            visits: (vRes.data ?? []) as MedicalVisitRow[],
            vets: vetList,
          }
        },
        {
          staleMs: 30_000,
          force,
          onBackgroundUpdate: (fresh: HistoryCachePayload) => {
            if (seq !== fetchSeq || key !== cacheKeyFor()) return
            applyData(fresh)
          },
        }
      )

      if (seq !== fetchSeq || key !== cacheKeyFor()) return
      applyData(data)
    } catch (err: any) {
      if (seq !== fetchSeq) return
      errorMsg.value = err?.message || 'Gagal memuat riwayat RME.'
    } finally {
      if (seq === fetchSeq) loading.value = false
    }
  }

  const refreshAll = () => {
    invalidateCache('medical:history:')
    return fetchAll(true)
  }

  watch([branchFilter, dateFrom, dateTo], () => {
    fetchAll()
  })

  onMounted(() => fetchAll())

  return {
    activeBranchId,
    branches,
    searchQuery,
    branchFilter,
    vetFilter,
    dateFrom,
    dateTo,
    loading,
    errorMsg,
    visits,
    filteredVisits,
    vets,
    getVetName,
    getBranchLabel,
    isForeignBranch,
    refreshAll,
  }
}
