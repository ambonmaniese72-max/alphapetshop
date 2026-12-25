import { computed, onMounted, ref, watch } from 'vue'
import { supabase } from '@/lib/supabase'
import { cachedFetch, getCached, invalidateCache } from '@/lib/globalCache'
import { useActiveBranch } from '@/composables/useActiveBranch'
import { useAuth } from '@/composables/useAuth'
import type {
  ClinicQueueRow,
  MedicalPetSignalment,
  MedicalVisitType,
  QueueStatus,
  TriageLevel,
} from '@/types/medical'

export interface VetOption {
  id: string
  name: string
  role: string
}

export interface AddQueuePayload {
  pet_id: string
  complaint: string
  triage_level: TriageLevel
  assigned_vet_id: string | null
  triage_notes: string
}

const VET_ROLES = new Set(['doctor', 'dokter', 'admin', 'owner'])

const getLocalToday = (): string => {
  const d = new Date()
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

const triagePriorityScore = (level: TriageLevel): number => {
  if (level === 'emergency') return 1
  if (level === 'urgent') return 2
  if (level === 'standard') return 3
  return 4
}

interface QueueCachePayload {
  queues: ClinicQueueRow[]
  pets: MedicalPetSignalment[]
  vets: VetOption[]
}

export function useMedicalQueue() {
  const { activeBranchId, activeBranch } = useActiveBranch()
  const { profile } = useAuth()
  let fetchSeq = 0

  const selectedDate = ref(getLocalToday())
  const statusFilter = ref<'all' | QueueStatus>('all')
  const triageFilter = ref<'all' | TriageLevel>('all')
  const searchQuery = ref('')

  const loading = ref(false)
  const saving = ref(false)
  const startingQueueId = ref<string | null>(null)
  const errorMsg = ref('')
  const successMsg = ref('')

  const queues = ref<ClinicQueueRow[]>([])
  const pets = ref<MedicalPetSignalment[]>([])
  const vets = ref<VetOption[]>([])

  const cacheKeyFor = (branch: string, date: string) => `medical:${branch}:queue:${date}`

  const filteredQueues = computed(() => {
    const q = searchQuery.value.trim().toLowerCase()
    return queues.value
      .filter((row) => {
        if (statusFilter.value !== 'all' && row.status !== statusFilter.value) return false
        if (triageFilter.value !== 'all' && row.triage_level !== triageFilter.value) return false
        if (!q) return true
        const petName = row.pets?.name?.toLowerCase() ?? ''
        const ownerName = row.pets?.owners?.name?.toLowerCase() ?? ''
        const complaint = row.complaint?.toLowerCase() ?? ''
        const chip = row.pets?.microchip_no?.toLowerCase() ?? ''
        return (
          petName.includes(q) ||
          ownerName.includes(q) ||
          complaint.includes(q) ||
          chip.includes(q) ||
          String(row.queue_number).includes(q)
        )
      })
      .sort((a, b) => {
        const order = (s: QueueStatus) => (s === 'diproses' ? 0 : s === 'menunggu' ? 1 : s === 'selesai' ? 2 : 3)
        const sDiff = order(a.status) - order(b.status)
        if (sDiff !== 0) return sDiff
        const pDiff = (a.priority_score ?? 3) - (b.priority_score ?? 3)
        if (pDiff !== 0) return pDiff
        return a.queue_number - b.queue_number
      })
  })

  const stats = computed(() => ({
    total: queues.value.length,
    waiting: queues.value.filter((q) => q.status === 'menunggu').length,
    inProgress: queues.value.filter((q) => q.status === 'diproses').length,
    done: queues.value.filter((q) => q.status === 'selesai').length,
  }))

  const vetMap = computed(() => {
    const map = new Map<string, VetOption>()
    for (const v of vets.value) map.set(v.id, v)
    return map
  })

  const getVetName = (id: string | null | undefined) => (id ? vetMap.value.get(id)?.name ?? '-' : '-')

  const applyPayload = (data: QueueCachePayload) => {
    queues.value = data.queues
    pets.value = data.pets
    vets.value = data.vets
  }

  const fetchAll = async (force = false) => {
    const seq = ++fetchSeq
    const branch = activeBranchId.value
    const date = selectedDate.value
    const key = cacheKeyFor(branch, date)
    const hasCache = !force && Boolean(getCached<QueueCachePayload>(key))

    if (!hasCache) loading.value = true
    errorMsg.value = ''

    try {
      const data = await cachedFetch<QueueCachePayload>(
        key,
        async () => {
          const [qRes, pRes, eRes] = await Promise.all([
            supabase
              .from('queues')
              .select('*, pets(*, owners(id, branch_id, name, phone_wa, address, customer_group, notes))')
              .eq('branch_id', branch)
              .eq('category', 'clinic')
              .eq('queue_date', date)
              .order('queue_number', { ascending: true }),
            supabase
              .from('pets')
              .select('*, owners(id, branch_id, name, phone_wa)')
              .order('name', { ascending: true })
              .limit(500),
            supabase
              .from('employees')
              .select('id, name, role')
              .eq('branch_id', branch)
              .eq('is_active', true)
              .order('name', { ascending: true }),
          ])

          if (qRes.error) throw qRes.error
          if (pRes.error) throw pRes.error
          if (eRes.error) throw eRes.error

          const vetList = ((eRes.data ?? []) as VetOption[]).filter((emp) =>
            VET_ROLES.has(String(emp.role || '').trim().toLowerCase())
          )

          return {
            queues: (qRes.data ?? []) as ClinicQueueRow[],
            pets: (pRes.data ?? []) as MedicalPetSignalment[],
            vets: vetList,
          }
        },
        {
          staleMs: 20_000,
          force,
          onBackgroundUpdate: (fresh: QueueCachePayload) => {
            if (seq !== fetchSeq || branch !== activeBranchId.value || date !== selectedDate.value) return
            applyPayload(fresh)
          },
        }
      )

      if (seq !== fetchSeq || branch !== activeBranchId.value || date !== selectedDate.value) return
      applyPayload(data)
    } catch (err: any) {
      if (seq !== fetchSeq || branch !== activeBranchId.value || date !== selectedDate.value) return
      errorMsg.value = err?.message || 'Gagal memuat antrean klinik.'
    } finally {
      if (seq === fetchSeq) loading.value = false
    }
  }

  const refreshAll = () => {
    invalidateCache(`medical:${activeBranchId.value}:queue:`)
    return fetchAll(true)
  }

  const addToQueue = async (payload: AddQueuePayload): Promise<boolean> => {
    if (!payload.pet_id) {
      errorMsg.value = 'Pilih pasien terlebih dahulu.'
      return false
    }
    const branch = activeBranchId.value
    const date = selectedDate.value
    saving.value = true
    errorMsg.value = ''
    successMsg.value = ''

    try {
      const nextNum =
        queues.value.reduce((max, row) => Math.max(max, Number(row.queue_number || 0)), 0) + 1

      const { error } = await supabase.from('queues').insert({
        branch_id: branch,
        pet_id: payload.pet_id,
        category: 'clinic',
        queue_number: nextNum,
        complaint: payload.complaint.trim() || null,
        status: 'menunggu',
        queue_date: date,
        triage_level: payload.triage_level,
        priority_score: triagePriorityScore(payload.triage_level),
        assigned_vet_id: payload.assigned_vet_id || null,
        triage_notes: payload.triage_notes.trim() || null,
        arrival_at: new Date().toISOString(),
      })

      if (error) throw error
      invalidateCache(`medical:${branch}:queue:`)
      if (branch !== activeBranchId.value) return false
      successMsg.value = `Pasien masuk antrean #${nextNum}.`
      await fetchAll(true)
      return true
    } catch (err: any) {
      errorMsg.value = err?.message || 'Gagal menambah antrean klinik.'
      return false
    } finally {
      saving.value = false
    }
  }

  const updateQueueRow = async (
    id: string,
    patch: Partial<{
      status: QueueStatus
      triage_level: TriageLevel
      assigned_vet_id: string | null
      triage_notes: string | null
    }>
  ) => {
    const branch = activeBranchId.value
    errorMsg.value = ''
    try {
      const payload: Record<string, unknown> = { ...patch }
      if (patch.triage_level) payload.priority_score = triagePriorityScore(patch.triage_level)
      if (patch.status === 'diproses') payload.started_at = new Date().toISOString()
      if (patch.status === 'selesai') payload.completed_at = new Date().toISOString()

      const { error } = await supabase
        .from('queues')
        .update(payload)
        .eq('id', id)
        .eq('branch_id', branch)
      if (error) throw error
      invalidateCache(`medical:${branch}:queue:`)
      await fetchAll(true)
    } catch (err: any) {
      errorMsg.value = err?.message || 'Gagal memperbarui antrean.'
    }
  }

  const startVisitFromQueue = async (
    queue: ClinicQueueRow,
    visitType: MedicalVisitType = 'outpatient'
  ): Promise<string | null> => {
    const branch = activeBranchId.value
    startingQueueId.value = queue.id
    errorMsg.value = ''
    try {
      // Cek apakah sudah ada medical_visits yang terhubung ke queue_id ini
      const { data: existing, error: exErr } = await supabase
        .from('medical_visits')
        .select('id')
        .eq('queue_id', queue.id)
        .eq('branch_id', branch)
        .order('check_in_at', { ascending: false })
        .limit(1)
        .maybeSingle()

      if (exErr) throw exErr
      if (existing?.id) {
        if (queue.status === 'menunggu') {
          await updateQueueRow(queue.id, { status: 'diproses' })
        }
        return String(existing.id)
      }

      const visitNumber = `V-${branch.toUpperCase().slice(0, 3)}-${selectedDate.value.replace(/-/g, '')}-${String(queue.queue_number).padStart(3, '0')}`
      const { data: created, error: insErr } = await supabase
        .from('medical_visits')
        .insert({
          branch_id: branch,
          pet_id: queue.pet_id,
          queue_id: queue.id,
          visit_number: visitNumber,
          visit_type: visitType,
          chief_complaint: queue.complaint || null,
          triage_level: queue.triage_level || 'standard',
          vet_staff_id: queue.assigned_vet_id || null,
          weight_kg: queue.pets?.last_weight_kg ?? null,
          status: 'aktif',
          check_in_at: new Date().toISOString(),
          created_by: profile.value?.auth_user_id ?? null,
        })
        .select('id')
        .single()

      if (insErr) throw insErr

      await supabase
        .from('queues')
        .update({
          status: 'diproses',
          started_at: new Date().toISOString(),
        })
        .eq('id', queue.id)
        .eq('branch_id', branch)

      invalidateCache(`medical:${branch}:`)
      return String(created.id)
    } catch (err: any) {
      errorMsg.value = err?.message || 'Gagal memulai pemeriksaan.'
      return null
    } finally {
      startingQueueId.value = null
    }
  }

  watch([activeBranchId, selectedDate], ([newBranch, newDate]) => {
    errorMsg.value = ''
    successMsg.value = ''
    if (!getCached<QueueCachePayload>(cacheKeyFor(newBranch, newDate))) {
      queues.value = []
    }
    fetchAll()
  })

  onMounted(() => fetchAll())

  return {
    activeBranchId,
    activeBranch,
    selectedDate,
    statusFilter,
    triageFilter,
    searchQuery,
    loading,
    saving,
    startingQueueId,
    errorMsg,
    successMsg,
    queues,
    filteredQueues,
    pets,
    vets,
    stats,
    getVetName,
    refreshAll,
    addToQueue,
    updateQueueRow,
    startVisitFromQueue,
  }
}
