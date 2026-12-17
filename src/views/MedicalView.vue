<script setup lang="ts">
import { ref, computed, onMounted } from 'vue'
import { supabase } from '@/lib/supabase'
import type { ClinicMedicine } from '@/types/database'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Plus, Trash2, Send, Stethoscope, X } from 'lucide-vue-next'

interface OwnerRow {
  id: string
  name: string
  phone_wa: string | null
}

interface PetRow {
  id: string
  owner_id: string
  name: string
  species: string
}

interface VisitRow {
  id: string
  pet_id: string
  visit_type: string
  weight_kg: number | null
  diagnosis: string | null
  check_in_at: string
  pets?: { name: string; species: string; owner_id: string; owners?: { name: string } }
}

interface UsedMed {
  medicine_id: string
  name: string
  base_unit: string
  dosage_used: number
  unit_price: number
  notes: string
}

const loading = ref(false)
const saving = ref(false)
const errorMsg = ref<string | null>(null)
const successMsg = ref<string | null>(null)

const owners = ref<OwnerRow[]>([])
const pets = ref<PetRow[]>([])
const medicines = ref<ClinicMedicine[]>([])
const recentVisits = ref<VisitRow[]>([])

// Quick New Visit form
const showForm = ref(true)
const selectedOwnerId = ref('')
const selectedPetId = ref('')
const visitType = ref<'outpatient' | 'inpatient' | 'vaccine'>('outpatient')
const weightKg = ref<number | undefined>(undefined)
const diagnosis = ref('')
const usedMeds = ref<UsedMed[]>([])

// Temp medicine picker
const pickMedId = ref('')
const pickDose = ref(0.5)
const pickNotes = ref('')

const filteredPets = computed(() =>
  selectedOwnerId.value ? pets.value.filter((p) => p.owner_id === selectedOwnerId.value) : pets.value
)

const formatIDR = (val: number) =>
  new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(val)

const totalMedCost = computed(() =>
  usedMeds.value.reduce((sum, m) => sum + m.dosage_used * m.unit_price, 0)
)

const fetchAll = async () => {
  loading.value = true
  errorMsg.value = null
  try {
    const [oRes, pRes, mRes, vRes] = await Promise.all([
      supabase.from('owners').select('id, name, phone_wa').order('name'),
      supabase.from('pets').select('id, owner_id, name, species').order('name'),
      supabase.from('clinic_medicines').select('*').order('name'),
      supabase
        .from('medical_visits')
        .select('id, pet_id, visit_type, weight_kg, diagnosis, check_in_at, pets(name, species, owner_id, owners(name))')
        .order('check_in_at', { ascending: false })
        .limit(15),
    ])
    if (oRes.error) throw oRes.error
    if (pRes.error) throw pRes.error
    if (mRes.error) throw mRes.error
    if (vRes.error) throw vRes.error

    owners.value = (oRes.data ?? []) as OwnerRow[]
    pets.value = (pRes.data ?? []) as PetRow[]
    medicines.value = (mRes.data ?? []) as ClinicMedicine[]
    recentVisits.value = (vRes.data ?? []) as unknown as VisitRow[]
  } catch (err: any) {
    errorMsg.value = err.message || 'Failed to load medical data'
  } finally {
    loading.value = false
  }
}

const addMedicine = () => {
  const med = medicines.value.find((m) => m.id === pickMedId.value)
  if (!med || pickDose.value <= 0) return
  usedMeds.value.push({
    medicine_id: med.id,
    name: med.name,
    base_unit: med.base_unit,
    dosage_used: Number(pickDose.value.toFixed(2)),
    unit_price: med.unit_price,
    notes: pickNotes.value.trim(),
  })
  pickMedId.value = ''
  pickDose.value = 0.5
  pickNotes.value = ''
}

const removeMedicine = (idx: number) => {
  usedMeds.value.splice(idx, 1)
}

const saveAndSendToBilling = async () => {
  if (!selectedPetId.value) {
    errorMsg.value = 'Please select a pet first.'
    return
  }
  saving.value = true
  errorMsg.value = null
  successMsg.value = null

  try {
    const pet = pets.value.find((p) => p.id === selectedPetId.value)
    const owner = owners.value.find((o) => o.id === pet?.owner_id)

    // 1. Insert medical_visits
    const { data: visit, error: vErr } = await supabase
      .from('medical_visits')
      .insert({
        pet_id: selectedPetId.value,
        visit_type: visitType.value,
        weight_kg: weightKg.value ?? null,
        diagnosis: diagnosis.value.trim() || null,
      })
      .select()
      .single()
    if (vErr) throw vErr

    // 2. Insert visit_medicines (trigger auto-decrements clinic_medicines stock)
    if (usedMeds.value.length > 0) {
      const medsPayload = usedMeds.value.map((m) => ({
        visit_id: visit.id,
        medicine_id: m.medicine_id,
        dosage_used: m.dosage_used,
        dosage_notes: m.notes || null,
      }))
      const { error: mErr } = await supabase.from('visit_medicines').insert(medsPayload)
      if (mErr) throw mErr
    }

    // 3. Create draft invoice in Sales / Billing
    const { data: inv, error: invErr } = await supabase
      .from('invoices')
      .insert({
        owner_id: owner?.id ?? null,
        visit_id: visit.id,
        customer_name: owner ? `${owner.name} (${pet?.name ?? 'Pet'})` : pet?.name ?? 'Clinic Client',
        total_amount: totalMedCost.value,
        status: 'draft',
      })
      .select()
      .single()
    if (invErr) throw invErr

    if (usedMeds.value.length > 0) {
      const itemsPayload = usedMeds.value.map((m) => ({
        invoice_id: inv.id,
        item_type: 'medicine',
        reference_id: m.medicine_id,
        description: m.name,
        qty: m.dosage_used,
        unit_price: m.unit_price,
        subtotal: m.dosage_used * m.unit_price,
      }))
      const { error: itemErr } = await supabase.from('invoice_items').insert(itemsPayload)
      if (itemErr) throw itemErr
    }

    successMsg.value = 'Visit saved & sent as Draft Invoice to Sales / Billing.'
    selectedPetId.value = ''
    weightKg.value = undefined
    diagnosis.value = ''
    usedMeds.value = []
    await fetchAll()
  } catch (err: any) {
    errorMsg.value = err.message || 'Failed to save medical visit'
  } finally {
    saving.value = false
  }
}

onMounted(fetchAll)
</script>

<template>
  <div class="space-y-6">
    <div class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
      <div>
        <h1 class="text-2xl font-semibold tracking-tight">Medical Records</h1>
        <p class="text-sm text-muted-foreground">Record visits, decimal medicine dosages, and send draft bills to Sales / Billing.</p>
      </div>
      <Button variant="outline" @click="showForm = !showForm">
        {{ showForm ? 'Hide Form' : 'New Visit' }}
      </Button>
    </div>

    <div v-if="errorMsg" class="rounded-md border border-border bg-muted px-4 py-3 text-sm flex items-center justify-between">
      <span>{{ errorMsg }}</span>
      <button @click="errorMsg = null"><X class="h-4 w-4" /></button>
    </div>

    <div v-if="successMsg" class="rounded-md border border-primary/40 bg-muted px-4 py-3 text-sm flex items-center justify-between">
      <span>{{ successMsg }}</span>
      <button @click="successMsg = null"><X class="h-4 w-4" /></button>
    </div>

    <!-- New Visit & Decimal Medicine Form -->
    <Card v-if="showForm">
      <CardHeader class="pb-3 border-b border-border">
        <CardTitle class="text-base flex items-center gap-2">
          <Stethoscope class="h-4 w-4" />
          <span>New Medical Visit</span>
        </CardTitle>
      </CardHeader>
      <CardContent class="p-4 space-y-4">
        <div class="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div class="space-y-1">
            <label class="text-xs font-medium">Owner</label>
            <select v-model="selectedOwnerId" class="w-full h-9 rounded-md border border-input bg-background px-3 text-sm">
              <option value="">All Owners</option>
              <option v-for="o in owners" :key="o.id" :value="o.id">{{ o.name }}</option>
            </select>
          </div>
          <div class="space-y-1">
            <label class="text-xs font-medium">Pet *</label>
            <select v-model="selectedPetId" class="w-full h-9 rounded-md border border-input bg-background px-3 text-sm">
              <option value="">Select Pet...</option>
              <option v-for="p in filteredPets" :key="p.id" :value="p.id">{{ p.name }} ({{ p.species }})</option>
            </select>
          </div>
          <div class="space-y-1">
            <label class="text-xs font-medium">Visit Type</label>
            <select v-model="visitType" class="w-full h-9 rounded-md border border-input bg-background px-3 text-sm">
              <option value="outpatient">Outpatient</option>
              <option value="inpatient">Inpatient</option>
              <option value="vaccine">Vaccine</option>
            </select>
          </div>
          <div class="space-y-1">
            <label class="text-xs font-medium">Weight (kg)</label>
            <Input v-model.number="weightKg" type="number" step="0.1" placeholder="3.5" />
          </div>
        </div>

        <div class="space-y-1">
          <label class="text-xs font-medium">Diagnosis / Notes</label>
          <Input v-model="diagnosis" placeholder="e.g. URI, mild fever, prescribed antibiotic..." />
        </div>

        <!-- Medicine Picker (supports decimal dosages) -->
        <div class="space-y-3 pt-2 border-t border-border">
          <p class="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Medicines Used (Decimal Supported)</p>
          <div class="flex flex-col sm:flex-row gap-2">
            <select v-model="pickMedId" class="flex-1 h-9 rounded-md border border-input bg-background px-3 text-sm">
              <option value="">Select medicine...</option>
              <option v-for="m in medicines" :key="m.id" :value="m.id">
                {{ m.name }} (Stock: {{ m.current_stock }} {{ m.base_unit }})
              </option>
            </select>
            <Input v-model.number="pickDose" type="number" step="0.01" class="w-full sm:w-28" placeholder="0.25" />
            <Input v-model="pickNotes" class="w-full sm:w-48" placeholder="Dosage notes..." />
            <Button type="button" variant="outline" @click="addMedicine" class="gap-1">
              <Plus class="h-4 w-4" />
              <span>Add</span>
            </Button>
          </div>

          <div v-if="usedMeds.length > 0" class="rounded-md border border-border overflow-x-auto">
            <table class="w-full text-sm">
              <thead class="border-b border-border text-muted-foreground text-xs">
                <tr>
                  <th class="text-left px-3 py-2 font-medium">Medicine</th>
                  <th class="text-right px-3 py-2 font-medium">Dose</th>
                  <th class="text-left px-3 py-2 font-medium">Notes</th>
                  <th class="text-right px-3 py-2 font-medium">Subtotal</th>
                  <th class="px-3 py-2"></th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="(m, i) in usedMeds" :key="i" class="border-b border-border last:border-0">
                  <td class="px-3 py-2 font-medium">{{ m.name }}</td>
                  <td class="px-3 py-2 text-right font-mono">{{ m.dosage_used }} {{ m.base_unit }}</td>
                  <td class="px-3 py-2 text-muted-foreground">{{ m.notes || '-' }}</td>
                  <td class="px-3 py-2 text-right">{{ formatIDR(m.dosage_used * m.unit_price) }}</td>
                  <td class="px-3 py-2 text-right">
                    <button @click="removeMedicine(i)" class="text-muted-foreground hover:text-foreground">
                      <Trash2 class="h-4 w-4" />
                    </button>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>

        <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2 border-t border-border">
          <div class="text-sm">
            <span class="text-muted-foreground">Medicine Subtotal: </span>
            <span class="font-bold">{{ formatIDR(totalMedCost) }}</span>
          </div>
          <Button :disabled="saving || !selectedPetId" @click="saveAndSendToBilling" class="gap-2">
            <Send class="h-4 w-4" />
            <span>{{ saving ? 'Saving...' : 'Save Visit & Send to Billing' }}</span>
          </Button>
        </div>
      </CardContent>
    </Card>

    <!-- Recent Visits List -->
    <Card>
      <CardHeader class="pb-3">
        <CardTitle class="text-base">Recent Medical Visits</CardTitle>
      </CardHeader>
      <CardContent class="p-0 overflow-x-auto">
        <div v-if="loading" class="p-6 text-sm text-muted-foreground">Loading...</div>
        <table v-else class="w-full text-sm">
          <thead class="border-b border-border text-muted-foreground">
            <tr>
              <th class="text-left font-medium px-4 py-3">Date</th>
              <th class="text-left font-medium px-4 py-3">Pet / Owner</th>
              <th class="text-left font-medium px-4 py-3">Type</th>
              <th class="text-left font-medium px-4 py-3">Diagnosis</th>
            </tr>
          </thead>
          <tbody>
            <tr v-if="recentVisits.length === 0">
              <td colspan="4" class="px-4 py-8 text-center text-muted-foreground">
                No medical visits yet. Add an owner & pet first in Clients & Pets.
              </td>
            </tr>
            <tr v-for="v in recentVisits" :key="v.id" class="border-b border-border last:border-0 hover:bg-muted/30">
              <td class="px-4 py-3 text-xs text-muted-foreground whitespace-nowrap">
                {{ new Date(v.check_in_at).toLocaleString('id-ID') }}
              </td>
              <td class="px-4 py-3">
                <div class="font-medium">{{ v.pets?.name || '-' }}</div>
                <div class="text-xs text-muted-foreground">{{ v.pets?.owners?.name || '-' }}</div>
              </td>
              <td class="px-4 py-3 capitalize">{{ v.visit_type }}</td>
              <td class="px-4 py-3 text-muted-foreground">{{ v.diagnosis || '-' }}</td>
            </tr>
          </tbody>
        </table>
      </CardContent>
    </Card>
  </div>
</template>
