<script setup lang="ts">
import { ref, computed, onMounted } from 'vue'
import { supabase } from '@/lib/supabase'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Plus, Search, PawPrint, UserPlus, X, Trash2, Pencil } from 'lucide-vue-next'

interface OwnerRow {
  id: string
  name: string
  phone_wa: string | null
  customer_group: string | null
  address: string | null
  notes: string | null
  created_at: string
}

interface PetRow {
  id: string
  owner_id: string
  name: string
  species: string
  breed: string | null
  gender: string | null
  age: string | null
  created_at: string
}

const GROUP_PRESETS = ['GROOMING ALPHA', 'KLINIK', 'PET HOTEL', 'VIP', 'RESELLER']

const loading = ref(false)
const saving = ref(false)
const errorMsg = ref<string | null>(null)
const successMsg = ref<string | null>(null)
let successTimer: ReturnType<typeof setTimeout> | null = null
const searchQuery = ref('')
const selectedGroupFilter = ref<string>('__all__')

const owners = ref<OwnerRow[]>([])
const pets = ref<PetRow[]>([])

const showOwnerModal = ref(false)
const showPetModal = ref(false)
const editingOwnerId = ref<string | null>(null)

const ownerForm = ref({
  name: '',
  phone_wa: '',
  customer_group: '',
  address: '',
  notes: '',
})

const petForm = ref({
  owner_id: '',
  name: '',
  species: 'Cat',
  breed: '',
  gender: 'Male',
  age: '',
})

const showSuccess = (msg: string) => {
  successMsg.value = msg
  if (successTimer) clearTimeout(successTimer)
  successTimer = setTimeout(() => {
    successMsg.value = null
  }, 4000)
}

const fetchAll = async () => {
  loading.value = true
  errorMsg.value = null
  try {
    const [oRes, pRes] = await Promise.all([
      supabase.from('owners').select('*').order('created_at', { ascending: false }),
      supabase.from('pets').select('*').order('created_at', { ascending: false }),
    ])
    if (oRes.error) throw oRes.error
    if (pRes.error) throw pRes.error
    owners.value = (oRes.data ?? []) as OwnerRow[]
    pets.value = (pRes.data ?? []) as PetRow[]
  } catch (err: any) {
    errorMsg.value = err.message || 'Failed to load clients & pets'
  } finally {
    loading.value = false
  }
}

const getOwnerPets = (ownerId: string) => pets.value.filter((p) => p.owner_id === ownerId)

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
    const petMatch = getOwnerPets(o.id).some((p) => p.name.toLowerCase().includes(q))
    return ownerMatch || petMatch
  })
})

const openAddOwner = () => {
  editingOwnerId.value = null
  ownerForm.value = { name: '', phone_wa: '', customer_group: '', address: '', notes: '' }
  showOwnerModal.value = true
}

const openEditOwner = (owner: OwnerRow) => {
  editingOwnerId.value = owner.id
  ownerForm.value = {
    name: owner.name,
    phone_wa: owner.phone_wa || '',
    customer_group: owner.customer_group || '',
    address: owner.address || '',
    notes: owner.notes || '',
  }
  showOwnerModal.value = true
}

const openAddPet = (ownerId: string) => {
  petForm.value = { owner_id: ownerId, name: '', species: 'Cat', breed: '', gender: 'Male', age: '' }
  showPetModal.value = true
}

const saveOwner = async () => {
  saving.value = true
  errorMsg.value = null
  try {
    const payload = {
      name: ownerForm.value.name.trim(),
      phone_wa: ownerForm.value.phone_wa.trim() || null,
      customer_group: ownerForm.value.customer_group.trim() || null,
      address: ownerForm.value.address.trim() || null,
      notes: ownerForm.value.notes.trim() || null,
    }
    if (editingOwnerId.value) {
      const { error } = await supabase.from('owners').update(payload).eq('id', editingOwnerId.value)
      if (error) throw error
      showSuccess('Data pelanggan berhasil diperbarui.')
    } else {
      const { error } = await supabase.from('owners').insert(payload)
      if (error) throw error
      showSuccess('Pelanggan baru berhasil ditambahkan.')
    }
    showOwnerModal.value = false
    editingOwnerId.value = null
    await fetchAll()
  } catch (err: any) {
    errorMsg.value = err.message || 'Failed to save owner'
  } finally {
    saving.value = false
  }
}

const savePet = async () => {
  saving.value = true
  errorMsg.value = null
  try {
    const { error } = await supabase.from('pets').insert({
      owner_id: petForm.value.owner_id,
      name: petForm.value.name.trim(),
      species: petForm.value.species.trim(),
      breed: petForm.value.breed.trim() || null,
      gender: petForm.value.gender || null,
      age: petForm.value.age.trim() || null,
    })
    if (error) throw error
    showPetModal.value = false
    showSuccess('Data hewan berhasil ditambahkan.')
    await fetchAll()
  } catch (err: any) {
    errorMsg.value = err.message || 'Failed to save pet'
  } finally {
    saving.value = false
  }
}

const deletePet = async (petId: string) => {
  if (!confirm('Delete this pet?')) return
  errorMsg.value = null
  try {
    const { error } = await supabase.from('pets').delete().eq('id', petId)
    if (error) throw error
    showSuccess('Data hewan dihapus.')
    await fetchAll()
  } catch (err: any) {
    errorMsg.value = err.message || 'Failed to delete pet'
  }
}

onMounted(fetchAll)
</script>

<template>
  <div class="space-y-6">
    <!-- Toast Notifications -->
    <div
      v-if="errorMsg"
      class="fixed top-4 right-4 z-[60] max-w-sm rounded-lg border border-destructive/40 bg-destructive text-destructive-foreground px-4 py-3 text-sm shadow-lg flex items-start gap-3"
    >
      <span class="flex-1 break-words">{{ errorMsg }}</span>
      <button type="button" @click="errorMsg = null"><X class="h-4 w-4" /></button>
    </div>
    <div
      v-if="successMsg"
      class="fixed top-4 right-4 z-[60] max-w-sm rounded-lg border border-border bg-primary text-primary-foreground px-4 py-3 text-sm shadow-lg flex items-start gap-3"
    >
      <span class="flex-1 break-words">{{ successMsg }}</span>
      <button type="button" @click="successMsg = null"><X class="h-4 w-4" /></button>
    </div>

    <!-- Header -->
    <div class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
      <div>
        <h1 class="text-2xl font-semibold tracking-tight">Clients & Pets</h1>
        <p class="text-sm text-muted-foreground">Manage pet owners, customer groups, and their registered pets.</p>
      </div>
      <div class="flex gap-2">
        <div class="relative w-full sm:w-64">
          <Search class="h-4 w-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
          <Input v-model="searchQuery" placeholder="Search owner, WA, group, or pet..." class="pl-9" />
        </div>
        <Button @click="openAddOwner" class="gap-2 whitespace-nowrap">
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
        :class="selectedGroupFilter === '__all__' ? 'bg-primary text-primary-foreground border-primary' : 'border-border text-muted-foreground hover:text-foreground'"
        @click="selectedGroupFilter = '__all__'"
      >
        Semua ({{ owners.length }})
      </button>
      <button
        type="button"
        class="px-3 py-1 rounded-full text-xs font-medium border transition-colors"
        :class="selectedGroupFilter === '__none__' ? 'bg-primary text-primary-foreground border-primary' : 'border-border text-muted-foreground hover:text-foreground'"
        @click="selectedGroupFilter = '__none__'"
      >
        Tanpa Grup
      </button>
      <button
        v-for="grp in allCustomerGroups"
        :key="grp"
        type="button"
        class="px-3 py-1 rounded-full text-xs font-medium border transition-colors"
        :class="selectedGroupFilter.toLowerCase() === grp.toLowerCase() ? 'bg-primary text-primary-foreground border-primary' : 'border-border text-muted-foreground hover:text-foreground'"
        @click="selectedGroupFilter = grp"
      >
        {{ grp }}
      </button>
    </div>

    <!-- Owners List -->
    <div v-if="loading" class="text-sm text-muted-foreground py-8">Loading clients...</div>

    <div v-else-if="filteredOwners.length === 0" class="rounded-md border border-dashed border-border p-10 text-center text-sm text-muted-foreground">
      No clients matching your filter. Click "Add Owner" to register a client.
    </div>

    <div v-else class="grid gap-4 md:grid-cols-2">
      <Card v-for="owner in filteredOwners" :key="owner.id">
        <CardHeader class="pb-3 flex flex-row items-start justify-between gap-2">
          <div class="min-w-0 space-y-1">
            <div class="flex flex-wrap items-center gap-1.5">
              <CardTitle class="text-base">{{ owner.name }}</CardTitle>
              <Badge v-if="owner.customer_group" variant="secondary" class="text-[10px] px-1.5 py-0">
                {{ owner.customer_group }}
              </Badge>
            </div>
            <p class="text-xs text-muted-foreground">
              {{ owner.phone_wa || 'No WhatsApp' }}
              <span v-if="owner.address"> • {{ owner.address }}</span>
            </p>
            <p v-if="owner.notes" class="text-[11px] text-muted-foreground italic">{{ owner.notes }}</p>
          </div>
          <div class="flex items-center gap-1.5 shrink-0">
            <Button variant="ghost" size="icon" class="h-8 w-8" @click="openEditOwner(owner)" title="Edit Owner">
              <Pencil class="h-3.5 w-3.5" />
            </Button>
            <Button variant="outline" size="sm" class="gap-1 h-8 text-xs" @click="openAddPet(owner.id)">
              <Plus class="h-3.5 w-3.5" />
              <span>Add Pet</span>
            </Button>
          </div>
        </CardHeader>
        <CardContent class="pt-0 space-y-2">
          <div v-if="getOwnerPets(owner.id).length === 0" class="text-xs text-muted-foreground italic">
            No pets registered yet.
          </div>
          <div
            v-for="pet in getOwnerPets(owner.id)"
            :key="pet.id"
            class="flex items-center justify-between rounded-md border border-border px-3 py-2 text-sm"
          >
            <div class="flex items-center gap-2.5">
              <PawPrint class="h-4 w-4 text-muted-foreground" />
              <div>
                <p class="font-medium leading-none">{{ pet.name }}</p>
                <p class="text-xs text-muted-foreground mt-1">
                  {{ pet.species }}<span v-if="pet.breed"> • {{ pet.breed }}</span><span v-if="pet.gender"> • {{ pet.gender }}</span><span v-if="pet.age"> • {{ pet.age }}</span>
                </p>
              </div>
            </div>
            <button @click="deletePet(pet.id)" class="text-muted-foreground hover:text-foreground">
              <Trash2 class="h-3.5 w-3.5" />
            </button>
          </div>
        </CardContent>
      </Card>
    </div>

    <!-- Add / Edit Owner Modal -->
    <div v-if="showOwnerModal" class="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4" @click.self="showOwnerModal = false">
      <Card class="w-full max-w-md bg-background border-border max-h-[90vh] overflow-y-auto">
        <CardHeader class="flex flex-row items-center justify-between pb-3">
          <CardTitle class="text-base">{{ editingOwnerId ? 'Edit Owner' : 'Add New Owner' }}</CardTitle>
          <button type="button" @click="showOwnerModal = false"><X class="h-4 w-4" /></button>
        </CardHeader>
        <CardContent>
          <form @submit.prevent="saveOwner" class="space-y-4">
            <div class="space-y-1">
              <label class="text-xs font-medium">Owner Name *</label>
              <Input v-model="ownerForm.name" required placeholder="Budi Santoso" />
            </div>
            <div class="space-y-1">
              <label class="text-xs font-medium">WhatsApp Number</label>
              <Input v-model="ownerForm.phone_wa" placeholder="081234567890" />
            </div>
            <div class="space-y-1.5">
              <label class="text-xs font-medium">Grup Pelanggan (opsional)</label>
              <div class="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  class="px-2 py-0.5 rounded-full text-[11px] border transition-colors"
                  :class="ownerForm.customer_group.trim() === '' ? 'bg-primary text-primary-foreground border-primary' : 'border-border text-muted-foreground hover:text-foreground'"
                  @click="ownerForm.customer_group = ''"
                >
                  Tanpa Grup
                </button>
                <button
                  v-for="grp in groupChipOptions"
                  :key="grp"
                  type="button"
                  class="px-2 py-0.5 rounded-full text-[11px] border transition-colors"
                  :class="ownerForm.customer_group.trim().toLowerCase() === grp.toLowerCase() ? 'bg-primary text-primary-foreground border-primary' : 'border-border text-muted-foreground hover:text-foreground'"
                  @click="ownerForm.customer_group = grp"
                >
                  {{ grp }}
                </button>
              </div>
              <Input v-model="ownerForm.customer_group" placeholder="Atau ketik nama grup baru..." class="h-8 text-xs" />
            </div>
            <div class="space-y-1">
              <label class="text-xs font-medium">Address</label>
              <Input v-model="ownerForm.address" placeholder="Dukuh Kupang, Surabaya" />
            </div>
            <div class="space-y-1">
              <label class="text-xs font-medium">Notes</label>
              <Input v-model="ownerForm.notes" placeholder="Optional notes..." />
            </div>
            <div class="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" @click="showOwnerModal = false">Cancel</Button>
              <Button type="submit" :disabled="saving">{{ saving ? 'Saving...' : (editingOwnerId ? 'Update Owner' : 'Save Owner') }}</Button>
            </div>
          </form>
        </CardContent>
      </Card>
    </div>

    <!-- Add Pet Modal -->
    <div v-if="showPetModal" class="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4" @click.self="showPetModal = false">
      <Card class="w-full max-w-md bg-background border-border">
        <CardHeader class="flex flex-row items-center justify-between pb-3">
          <CardTitle class="text-base">Register New Pet</CardTitle>
          <button type="button" @click="showPetModal = false"><X class="h-4 w-4" /></button>
        </CardHeader>
        <CardContent>
          <form @submit.prevent="savePet" class="space-y-4">
            <div class="space-y-1">
              <label class="text-xs font-medium">Pet Name *</label>
              <Input v-model="petForm.name" required placeholder="Mochi" />
            </div>
            <div class="grid grid-cols-2 gap-3">
              <div class="space-y-1">
                <label class="text-xs font-medium">Species *</label>
                <select v-model="petForm.species" class="w-full h-9 rounded-md border border-input bg-background px-3 text-sm">
                  <option value="Cat">Cat</option>
                  <option value="Dog">Dog</option>
                  <option value="Rabbit">Rabbit</option>
                  <option value="Bird">Bird</option>
                  <option value="Other">Other</option>
                </select>
              </div>
              <div class="space-y-1">
                <label class="text-xs font-medium">Gender</label>
                <select v-model="petForm.gender" class="w-full h-9 rounded-md border border-input bg-background px-3 text-sm">
                  <option value="Male">Male</option>
                  <option value="Female">Female</option>
                </select>
              </div>
            </div>
            <div class="grid grid-cols-2 gap-3">
              <div class="space-y-1">
                <label class="text-xs font-medium">Breed</label>
                <Input v-model="petForm.breed" placeholder="Persian / Domestic" />
              </div>
              <div class="space-y-1">
                <label class="text-xs font-medium">Age</label>
                <Input v-model="petForm.age" placeholder="2 years" />
              </div>
            </div>
            <div class="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" @click="showPetModal = false">Cancel</Button>
              <Button type="submit" :disabled="saving">{{ saving ? 'Saving...' : 'Save Pet' }}</Button>
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  </div>
</template>