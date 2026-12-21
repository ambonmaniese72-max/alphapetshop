<script setup lang="ts">
import { ref, computed, watch } from 'vue'
import type { OwnerRow, PetOption, QuickOwnerPayload } from '@/types/pos'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Search, X, UserPlus, Check, PawPrint } from 'lucide-vue-next'

const GROUP_PRESETS = ['GROOMING ALPHA', 'KLINIK', 'PET HOTEL', 'VIP', 'RESELLER']

const props = defineProps<{
  showPicker: boolean
  showQuickAdd: boolean
  quickAddPrefill: string
  owners: OwnerRow[]
  pets: PetOption[]
  selectedOwnerId: string | null
  branchName: string
  savingOwner: boolean
}>()

const emit = defineEmits<{
  (e: 'close-picker'): void
  (e: 'close-quick-add'): void
  (e: 'request-quick-add', prefill: string): void
  (e: 'select-owner', owner: OwnerRow): void
  (e: 'save-owner', payload: QuickOwnerPayload): void
}>()

const customerSearch = ref('')
const customerGroupFilter = ref<string>('__all__')
const quickAddPet = ref(false)
const quickOwnerForm = ref({
  name: '',
  phone_wa: '',
  customer_group: '',
  address: '',
  notes: '',
})
const quickPetForm = ref({
  name: '',
  species: 'Cat',
  gender: 'Male',
})

const normalizePhone = (val: string | null | undefined) =>
  (val || '').replace(/\D/g, '').replace(/^62/, '0')

const getOwnerPets = (ownerId: string) => props.pets.filter((p) => p.owner_id === ownerId)

const initQuickForm = (prefill: string) => {
  const raw = prefill.trim()
  const looksLikePhone = raw.length >= 6 && /^[\d\s+\-]+$/.test(raw)
  quickOwnerForm.value = {
    name: raw && !looksLikePhone ? raw : '',
    phone_wa: looksLikePhone ? raw : '',
    customer_group:
      customerGroupFilter.value !== '__all__' && customerGroupFilter.value !== '__none__'
        ? customerGroupFilter.value
        : '',
    address: '',
    notes: '',
  }
  quickAddPet.value = false
  quickPetForm.value = { name: '', species: 'Cat', gender: 'Male' }
}

watch(
  () => props.branchName,
  () => {
    customerSearch.value = ''
    customerGroupFilter.value = '__all__'
  }
)

watch(
  () => props.showPicker,
  (open) => {
    if (open) customerSearch.value = ''
  }
)

watch(
  () => props.showQuickAdd,
  (open) => {
    if (open) initQuickForm(props.quickAddPrefill)
  }
)

const allCustomerGroups = computed(() => {
  const seen = new Map<string, string>()
  for (const o of props.owners) {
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
  const q = customerSearch.value.toLowerCase().trim()
  return props.owners.filter((o) => {
    const groupVal = (o.customer_group || '').trim()
    if (customerGroupFilter.value === '__none__' && groupVal !== '') return false
    if (
      customerGroupFilter.value !== '__all__' &&
      customerGroupFilter.value !== '__none__' &&
      groupVal.toLowerCase() !== customerGroupFilter.value.toLowerCase()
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

const duplicatePhoneOwner = computed(() => {
  const norm = normalizePhone(quickOwnerForm.value.phone_wa)
  if (norm.length < 8) return null
  return props.owners.find((o) => normalizePhone(o.phone_wa) === norm) ?? null
})

const submitQuickOwner = () => {
  emit('save-owner', {
    name: quickOwnerForm.value.name,
    phone_wa: quickOwnerForm.value.phone_wa,
    customer_group: quickOwnerForm.value.customer_group,
    address: quickOwnerForm.value.address,
    notes: quickOwnerForm.value.notes,
    addPet: quickAddPet.value,
    petName: quickPetForm.value.name,
    petSpecies: quickPetForm.value.species,
    petGender: quickPetForm.value.gender,
  })
}
</script>

<template>
  <!-- Modal Pilih Pelanggan -->
  <div
    v-if="showPicker"
    class="print:hidden fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
    @click.self="emit('close-picker')"
  >
    <Card class="w-full max-w-lg bg-background border-border max-h-[88vh] flex flex-col overflow-hidden">
      <CardHeader class="flex flex-row items-center justify-between pb-3 border-b border-border shrink-0">
        <div>
          <CardTitle class="text-base">Pilih Pelanggan — {{ branchName }}</CardTitle>
          <p class="text-[11px] text-muted-foreground">Cari nama, No. WA, hewan, atau filter grup pelanggan.</p>
        </div>
        <button type="button" @click="emit('close-picker')"><X class="h-4 w-4" /></button>
      </CardHeader>

      <CardContent class="p-4 space-y-3 flex flex-col min-h-0">
        <div class="flex gap-2 shrink-0">
          <div class="relative flex-1">
            <Search class="h-4 w-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
            <Input v-model="customerSearch" placeholder="Cari nama, WA, hewan, atau grup..." class="pl-9 h-9 text-sm" />
          </div>
          <Button type="button" size="sm" class="h-9 gap-1.5 shrink-0" @click="emit('request-quick-add', customerSearch)">
            <UserPlus class="h-4 w-4" />
            <span>Baru</span>
          </Button>
        </div>

        <div class="flex flex-wrap gap-1.5 shrink-0">
          <button
            type="button"
            class="px-2.5 py-1 rounded-full text-xs font-medium border transition-colors"
            :class="customerGroupFilter === '__all__' ? 'bg-primary text-primary-foreground border-primary' : 'border-border text-muted-foreground hover:text-foreground'"
            @click="customerGroupFilter = '__all__'"
          >
            Semua ({{ owners.length }})
          </button>
          <button
            type="button"
            class="px-2.5 py-1 rounded-full text-xs font-medium border transition-colors"
            :class="customerGroupFilter === '__none__' ? 'bg-primary text-primary-foreground border-primary' : 'border-border text-muted-foreground hover:text-foreground'"
            @click="customerGroupFilter = '__none__'"
          >
            Tanpa Grup
          </button>
          <button
            v-for="grp in allCustomerGroups"
            :key="grp"
            type="button"
            class="px-2.5 py-1 rounded-full text-xs font-medium border transition-colors"
            :class="customerGroupFilter.toLowerCase() === grp.toLowerCase() ? 'bg-primary text-primary-foreground border-primary' : 'border-border text-muted-foreground hover:text-foreground'"
            @click="customerGroupFilter = grp"
          >
            {{ grp }}
          </button>
        </div>

        <div class="overflow-y-auto flex-1 space-y-1.5 pr-1 min-h-[160px]">
          <div v-if="filteredOwners.length === 0" class="py-8 text-center space-y-2 border border-dashed border-border rounded-md">
            <p class="text-xs text-muted-foreground">Tidak ada pelanggan yang cocok di {{ branchName }}.</p>
            <Button type="button" size="sm" variant="outline" class="gap-1.5" @click="emit('request-quick-add', customerSearch)">
              <UserPlus class="h-3.5 w-3.5" />
              <span>Tambah Pelanggan Baru</span>
            </Button>
          </div>

          <button
            v-for="owner in filteredOwners"
            :key="owner.id"
            type="button"
            @click="emit('select-owner', owner)"
            class="w-full text-left rounded-md border px-3 py-2.5 flex items-center justify-between gap-2 transition-colors"
            :class="selectedOwnerId === owner.id ? 'border-primary bg-primary/5' : 'border-border hover:bg-muted/60'"
          >
            <div class="min-w-0 space-y-0.5">
              <div class="flex flex-wrap items-center gap-1.5">
                <span class="font-medium text-sm truncate">{{ owner.name }}</span>
                <Badge v-if="owner.customer_group" variant="secondary" class="text-[10px] px-1.5 py-0">
                  {{ owner.customer_group }}
                </Badge>
              </div>
              <p class="text-xs text-muted-foreground">
                {{ owner.phone_wa || 'Belum ada WA' }}
                <span v-if="owner.address"> · {{ owner.address }}</span>
              </p>
              <p v-if="getOwnerPets(owner.id).length > 0" class="text-[11px] text-muted-foreground flex items-center gap-1">
                <PawPrint class="h-3 w-3 shrink-0" />
                <span class="truncate">{{ getOwnerPets(owner.id).map((p) => `${p.name} (${p.species})`).join(', ') }}</span>
              </p>
            </div>
            <Check v-if="selectedOwnerId === owner.id" class="h-4 w-4 text-primary shrink-0" />
          </button>
        </div>
      </CardContent>
    </Card>
  </div>

  <!-- Modal Quick-Add Pelanggan -->
  <div
    v-if="showQuickAdd"
    class="print:hidden fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
    @click.self="emit('close-quick-add')"
  >
    <Card class="w-full max-w-md bg-background border-border max-h-[90vh] overflow-y-auto">
      <CardHeader class="flex flex-row items-center justify-between pb-3 border-b border-border">
        <CardTitle class="text-base flex items-center gap-2">
          <UserPlus class="h-4 w-4" />
          <span>Tambah Pelanggan Baru ({{ branchName }})</span>
        </CardTitle>
        <button type="button" @click="emit('close-quick-add')"><X class="h-4 w-4" /></button>
      </CardHeader>

      <CardContent class="pt-4">
        <form @submit.prevent="submitQuickOwner" class="space-y-3.5">
          <div class="space-y-1">
            <label class="text-xs font-medium">Nama Pelanggan *</label>
            <Input v-model="quickOwnerForm.name" required placeholder="Contoh: Budi Santoso" />
          </div>

          <div class="space-y-1">
            <label class="text-xs font-medium">No. WhatsApp</label>
            <Input v-model="quickOwnerForm.phone_wa" placeholder="081234567890" />
            <div
              v-if="duplicatePhoneOwner"
              class="rounded-md border border-amber-500/40 bg-amber-500/10 px-2.5 py-2 text-[11px] flex items-center justify-between gap-2"
            >
              <span class="truncate">No. WA mirip dengan <strong>{{ duplicatePhoneOwner.name }}</strong></span>
              <Button type="button" size="sm" variant="outline" class="h-6 px-2 text-[11px] shrink-0" @click="emit('select-owner', duplicatePhoneOwner)">
                Pilih
              </Button>
            </div>
          </div>

          <div class="space-y-1.5">
            <label class="text-xs font-medium">Grup Pelanggan (opsional)</label>
            <div class="flex flex-wrap gap-1.5">
              <button
                type="button"
                class="px-2 py-0.5 rounded-full text-[11px] border transition-colors"
                :class="quickOwnerForm.customer_group.trim() === '' ? 'bg-primary text-primary-foreground border-primary' : 'border-border text-muted-foreground hover:text-foreground'"
                @click="quickOwnerForm.customer_group = ''"
              >
                Tanpa Grup
              </button>
              <button
                v-for="grp in groupChipOptions"
                :key="grp"
                type="button"
                class="px-2 py-0.5 rounded-full text-[11px] border transition-colors"
                :class="quickOwnerForm.customer_group.trim().toLowerCase() === grp.toLowerCase() ? 'bg-primary text-primary-foreground border-primary' : 'border-border text-muted-foreground hover:text-foreground'"
                @click="quickOwnerForm.customer_group = grp"
              >
                {{ grp }}
              </button>
            </div>
            <Input v-model="quickOwnerForm.customer_group" placeholder="Atau ketik nama grup baru..." class="h-8 text-xs" />
          </div>

          <div class="space-y-1">
            <label class="text-xs font-medium">Alamat (opsional)</label>
            <Input v-model="quickOwnerForm.address" placeholder="Alamat pelanggan" />
          </div>

          <div class="space-y-1">
            <label class="text-xs font-medium">Catatan (opsional)</label>
            <Input v-model="quickOwnerForm.notes" placeholder="Preferensi, alergi, dll..." />
          </div>

          <div class="rounded-md border border-border p-2.5 space-y-2.5">
            <label class="flex items-center gap-2 text-xs font-medium cursor-pointer select-none">
              <input v-model="quickAddPet" type="checkbox" class="rounded border-input" />
              <PawPrint class="h-3.5 w-3.5 text-muted-foreground" />
              <span>Sekalian tambah data hewan (opsional)</span>
            </label>
            <div v-if="quickAddPet" class="space-y-2">
              <Input v-model="quickPetForm.name" placeholder="Nama hewan (Mochi)" class="h-8 text-xs" />
              <div class="grid grid-cols-2 gap-2">
                <select v-model="quickPetForm.species" class="h-8 rounded-md border border-input bg-background px-2 text-xs">
                  <option value="Cat">Kucing (Cat)</option>
                  <option value="Dog">Anjing (Dog)</option>
                  <option value="Rabbit">Kelinci (Rabbit)</option>
                  <option value="Bird">Burung (Bird)</option>
                  <option value="Other">Lainnya (Other)</option>
                </select>
                <select v-model="quickPetForm.gender" class="h-8 rounded-md border border-input bg-background px-2 text-xs">
                  <option value="Male">Jantan</option>
                  <option value="Female">Betina</option>
                </select>
              </div>
            </div>
          </div>

          <div class="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" @click="emit('close-quick-add')">Batal</Button>
            <Button type="submit" :disabled="savingOwner">
              {{ savingOwner ? 'Menyimpan...' : 'Simpan & Pilih' }}
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  </div>
</template>
