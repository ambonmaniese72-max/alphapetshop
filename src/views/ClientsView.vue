<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { Search, UserPlus, X } from 'lucide-vue-next'
import { supabase } from '@/lib/supabase'
import { cachedFetch, getCached, invalidateCache } from '@/lib/globalCache'
import { useActiveBranch } from '@/composables/useActiveBranch'
import OwnerCard from '@/components/clients/OwnerCard.vue'
import OwnerFormModal from '@/components/clients/OwnerFormModal.vue'
import PetFormModal from '@/components/clients/PetFormModal.vue'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  GROUP_PRESETS,
  type OwnerPayload,
  type OwnerRow,
  type PetPayload,
  type PetRow,
} from '@/types/client'

const { activeBranchId, activeBranch } = useActiveBranch()

const loading = ref(false)
const saving = ref(false)
const errorMsg = ref<string | null>(null)
const successMsg = ref<string | null>(null)
let successTimer: ReturnType<typeof setTimeout> | null = null
let fetchSeq = 0

const searchQuery = ref('')
const selectedGroupFilter = ref<string>('__all__')

const owners = ref<OwnerRow[]>([])
const pets = ref<PetRow[]>([])

const showOwnerModal = ref(false)
const editingOwner = ref<OwnerRow | null>(null)
const showPetModal = ref(false)
const petOwnerId = ref('')

const showSuccess = (msg: string) => {
  successMsg.value = msg
  if (successTimer) clearTimeout(successTimer)
  successTimer = setTimeout(() => {
    successMsg.value = null
  }, 4000)
}

const formatSaveError = (err: unknown, fallback: string) => {
  const msg = String((err as { message?: string })?.message || '')
  if (msg.includes('owners_no_wa_key')) {
    return 'Constraint WhatsApp masih global di database. Jalankan SQL owners_branch_phone_wa_key dulu.'
  }
  if (msg.includes('owners_branch_phone_wa_key')) {
    return 'Nomor WhatsApp sudah terdaftar di outlet ini.'
  }
  return msg || fallback
}

interface ClientsCacheData {
  owners: OwnerRow[]
  pets: PetRow[]
}

const fetchAll = async (force = false) => {
  const seq = ++fetchSeq
  const branch = activeBranchId.value
  const cacheKey = `clients:${branch}:all`
  const hasCache = !force && Boolean(getCached<ClientsCacheData>(cacheKey))
  if (!hasCache) loading.value = true
  errorMsg.value = null
  try {
    const data = await cachedFetch<ClientsCacheData>(
      cacheKey,
      async () => {
        const [oRes, pRes] = await Promise.all([
          supabase
            .from('owners')
            .select('*')
            .eq('branch_id', branch)
            .order('created_at', { ascending: false }),
          supabase
            .from('pets')
            .select('*')
            .eq('branch_id', branch)
            .order('created_at', { ascending: false }),
        ])
        if (oRes.error) throw oRes.error
        if (pRes.error) throw pRes.error
        return {
          owners: (oRes.data ?? []) as OwnerRow[],
          pets: (pRes.data ?? []) as PetRow[],
        }
      },
      {
        staleMs: 60_000,
        force,
        onBackgroundUpdate: (fresh: ClientsCacheData) => {
          if (seq !== fetchSeq || branch !== activeBranchId.value) return
          owners.value = fresh.owners
          pets.value = fresh.pets
        },
      }
    )
    if (seq !== fetchSeq || branch !== activeBranchId.value) return
    owners.value = data.owners
    pets.value = data.pets
  } catch (err) {
    if (seq !== fetchSeq || branch !== activeBranchId.value) return
    errorMsg.value =
      (err as { message?: string })?.message || 'Failed to load clients & pets'
  } finally {
    if (seq === fetchSeq) loading.value = false
  }
}

const getOwnerPets = (ownerId: string) =>
  pets.value.filter((p) => p.owner_id === ownerId)

const petOwnerName = computed(
  () => owners.value.find((o) => o.id === petOwnerId.value)?.name || ''
)

const allCustomerGroups = computed(() => {
  const seen = new Map<string, string>()
  for (const o of owners.value) {
    const g = (o.customer_group || '').trim()
    if (!g) continue
    const key = g.toLowerCase()
    if (!seen.has(key)) seen.set(key, g)
  }
  return Array.from(seen.values()).sort((a, b) => a.localeCompare(b, 'id'))
})

const groupChipOptions = computed(() => {
  const seen = new Map<string, string>()
  for (const g of [...GROUP_PRESETS, ...allCustomerGroups.value]) {
    const trimmed = g.trim()
    if (!trimmed) continue
    const key = trimmed.toLowerCase()
    if (!seen.has(key)) seen.set(key, trimmed)
  }
  return Array.from(seen.values())
})

const filteredOwners = computed(() => {
  const q = searchQuery.value.toLowerCase().trim()
  return owners.value.filter((o) => {
    const groupVal = (o.customer_group || '').trim()
    if (selectedGroupFilter.value === '__none__' && groupVal !== '') return false
    if (
      selectedGroupFilter.value !== '__all__' &&
      selectedGroupFilter.value !== '__none__' &&
      groupVal.toLowerCase() !== selectedGroupFilter.value.toLowerCase()
    ) {
      return false
    }
    if (!q) return true
    const ownerMatch =
      o.name.toLowerCase().includes(q) ||
      (o.phone_wa ?? '').toLowerCase().includes(q) ||
      groupVal.toLowerCase().includes(q)
    const petMatch = getOwnerPets(o.id).some((p) =>
      p.name.toLowerCase().includes(q)
    )
    return ownerMatch || petMatch
  })
})

const openAddOwner = () => {
  editingOwner.value = null
  showOwnerModal.value = true
}

const openEditOwner = (owner: OwnerRow) => {
  editingOwner.value = owner
  showOwnerModal.value = true
}

const openAddPet = (ownerId: string) => {
  petOwnerId.value = ownerId
  showPetModal.value = true
}

const handleSaveOwner = async (payload: OwnerPayload) => {
  const branch = activeBranchId.value
  saving.value = true
  errorMsg.value = null
  try {
    if (editingOwner.value?.id) {
      const { error } = await supabase
        .from('owners')
        .update(payload)
        .eq('id', editingOwner.value.id)
        .eq('branch_id', branch)
      if (error) throw error
      showSuccess('Data pelanggan berhasil diperbarui.')
    } else {
      const { error } = await supabase.from('owners').insert({
        ...payload,
        branch_id: branch,
      })
      if (error) throw error
      showSuccess('Pelanggan baru berhasil ditambahkan.')
    }
    invalidateCache(`clients:${branch}:`)
    if (branch !== activeBranchId.value) return
    showOwnerModal.value = false
    editingOwner.value = null
    await fetchAll(true)
  } catch (err) {
    errorMsg.value = formatSaveError(err, 'Failed to save owner')
  } finally {
    saving.value = false
  }
}

const handleSavePet = async (payload: PetPayload) => {
  const branch = activeBranchId.value
  saving.value = true
  errorMsg.value = null
  try {
    const { error } = await supabase.from('pets').insert({
      ...payload,
      branch_id: branch,
    })
    if (error) throw error
    invalidateCache(`clients:${branch}:`)
    if (branch !== activeBranchId.value) return
    showPetModal.value = false
    showSuccess('Data hewan berhasil ditambahkan.')
    await fetchAll(true)
  } catch (err) {
    errorMsg.value =
      (err as { message?: string })?.message || 'Failed to save pet'
  } finally {
    saving.value = false
  }
}

const deletePet = async (petId: string) => {
  if (!confirm('Delete this pet?')) return
  const branch = activeBranchId.value
  errorMsg.value = null
  try {
    const { error } = await supabase
      .from('pets')
      .delete()
      .eq('id', petId)
      .eq('branch_id', branch)
    if (error) throw error
    invalidateCache(`clients:${branch}:`)
    if (branch !== activeBranchId.value) return
    showSuccess('Data hewan dihapus.')
    await fetchAll(true)
  } catch (err) {
    errorMsg.value =
      (err as { message?: string })?.message || 'Failed to delete pet'
  }
}

watch(activeBranchId, (newBranch) => {
  showOwnerModal.value = false
  showPetModal.value = false
  editingOwner.value = null
  petOwnerId.value = ''
  selectedGroupFilter.value = '__all__'
  searchQuery.value = ''
  if (!getCached<ClientsCacheData>(`clients:${newBranch}:all`)) {
    owners.value = []
    pets.value = []
  }
  fetchAll()
})

onMounted(() => fetchAll())
</script>

<template>
  <div class="space-y-6">
    <!-- Toast Notifications -->
    <div
      v-if="errorMsg"
      class="fixed top-4 right-4 z-[60] max-w-sm rounded-lg border border-destructive/40 bg-destructive text-destructive-foreground px-4 py-3 text-sm shadow-lg flex items-start gap-3"
    >
      <span class="flex-1 break-words">{{ errorMsg }}</span>
      <button type="button" @click="errorMsg = null">
        <X class="h-4 w-4" />
      </button>
    </div>
    <div
      v-if="successMsg"
      class="fixed top-4 right-4 z-[60] max-w-sm rounded-lg border border-border bg-primary text-primary-foreground px-4 py-3 text-sm shadow-lg flex items-start gap-3"
    >
      <span class="flex-1 break-words">{{ successMsg }}</span>
      <button type="button" @click="successMsg = null">
        <X class="h-4 w-4" />
      </button>
    </div>

    <!-- Header -->
    <div
      class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4"
    >
      <div>
        <h1 class="text-2xl font-semibold tracking-tight">Clients & Pets</h1>
        <p class="text-sm text-muted-foreground">
          Manage pet owners, customer groups, and registered pets — Outlet:
          <strong class="text-foreground">{{ activeBranch.name }}</strong>.
        </p>
      </div>
      <div class="flex gap-2">
        <div class="relative w-full sm:w-64">
          <Search
            class="h-4 w-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"
          />
          <Input
            v-model="searchQuery"
            placeholder="Search owner, WA, group, or pet..."
            class="pl-9"
          />
        </div>
        <Button class="gap-2 whitespace-nowrap" @click="openAddOwner">
          <UserPlus class="h-4 w-4" />
          <span>Add Owner</span>
        </Button>
      </div>
    </div>

    <!-- Customer Group Filter Chips -->
    <div class="flex flex-wrap gap-1.5">
      <button
        type="button"
        class="px-3 py-1 rounded-full text-xs font-medium border transition-colors"
        :class="
          selectedGroupFilter === '__all__'
            ? 'bg-primary text-primary-foreground border-primary'
            : 'border-border text-muted-foreground hover:text-foreground'
        "
        @click="selectedGroupFilter = '__all__'"
      >
        Semua ({{ owners.length }})
      </button>
      <button
        type="button"
        class="px-3 py-1 rounded-full text-xs font-medium border transition-colors"
        :class="
          selectedGroupFilter === '__none__'
            ? 'bg-primary text-primary-foreground border-primary'
            : 'border-border text-muted-foreground hover:text-foreground'
        "
        @click="selectedGroupFilter = '__none__'"
      >
        Tanpa Grup
      </button>
      <button
        v-for="grp in allCustomerGroups"
        :key="grp"
        type="button"
        class="px-3 py-1 rounded-full text-xs font-medium border transition-colors"
        :class="
          selectedGroupFilter.toLowerCase() === grp.toLowerCase()
            ? 'bg-primary text-primary-foreground border-primary'
            : 'border-border text-muted-foreground hover:text-foreground'
        "
        @click="selectedGroupFilter = grp"
      >
        {{ grp }}
      </button>
    </div>

    <!-- Owners List -->
    <div v-if="loading" class="text-sm text-muted-foreground py-8">
      Loading clients...
    </div>

    <div
      v-else-if="filteredOwners.length === 0"
      class="rounded-md border border-dashed border-border p-10 text-center text-sm text-muted-foreground"
    >
      Belum ada pelanggan yang cocok di <b>{{ activeBranch.name }}</b>. Klik
      "Add Owner" untuk menambah data.
    </div>

    <div v-else class="grid gap-4 md:grid-cols-2">
      <OwnerCard
        v-for="owner in filteredOwners"
        :key="owner.id"
        :owner="owner"
        :pets="getOwnerPets(owner.id)"
        @edit="openEditOwner"
        @add-pet="openAddPet"
        @delete-pet="deletePet"
      />
    </div>

    <OwnerFormModal
      v-if="showOwnerModal"
      :owner="editingOwner"
      :branch-name="activeBranch.name"
      :group-chip-options="groupChipOptions"
      :saving="saving"
      @close="showOwnerModal = false"
      @save="handleSaveOwner"
    />

    <PetFormModal
      v-if="showPetModal"
      :owner-id="petOwnerId"
      :owner-name="petOwnerName"
      :branch-name="activeBranch.name"
      :saving="saving"
      @close="showPetModal = false"
      @save="handleSavePet"
    />
  </div>
</template>