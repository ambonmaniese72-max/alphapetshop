<script setup lang="ts">
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import {
  Plus,
  RefreshCw,
  Search,
  Stethoscope,
  X,
  Play,
  CheckCircle2,
  Ban,
} from 'lucide-vue-next'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { useMedicalQueue } from '@/composables/useMedicalQueue'
import { useI18n } from '@/composables/useI18n'
import {
  formatPetAge,
  getQueueStatusBadgeClass,
  getQueueStatusLabel,
  getTriageBadgeClass,
  getTriageLabel,
} from '@/utils/medical'
import type { ClinicQueueRow, QueueStatus, TriageLevel } from '@/types/medical'

const router = useRouter()
const { locale } = useI18n()
const {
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
  filteredQueues,
  pets,
  vets,
  stats,
  getVetName,
  refreshAll,
  addToQueue,
  updateQueueRow,
  startVisitFromQueue,
} = useMedicalQueue()

const showAddForm = ref(false)
const petSearch = ref('')
const formPetId = ref('')
const formComplaint = ref('')
const formTriage = ref<TriageLevel>('standard')
const formVetId = ref('')
const formNotes = ref('')

const filteredPetOptions = computed(() => {
  const q = petSearch.value.trim().toLowerCase()
  if (!q) return pets.value.slice(0, 60)
  return pets.value
    .filter((p) => {
      const owner = p.owners?.name?.toLowerCase() ?? ''
      const chip = p.microchip_no?.toLowerCase() ?? ''
      return p.name.toLowerCase().includes(q) || owner.includes(q) || chip.includes(q)
    })
    .slice(0, 60)
})

const handleSubmitQueue = async () => {
  const ok = await addToQueue({
    pet_id: formPetId.value,
    complaint: formComplaint.value,
    triage_level: formTriage.value,
    assigned_vet_id: formVetId.value || null,
    triage_notes: formNotes.value,
  })
  if (ok) {
    formPetId.value = ''
    formComplaint.value = ''
    formTriage.value = 'standard'
    formVetId.value = ''
    formNotes.value = ''
    petSearch.value = ''
    showAddForm.value = false
  }
}

const handleStartExam = async (row: ClinicQueueRow) => {
  const visitId = await startVisitFromQueue(row)
  if (visitId) {
    await router.push(`/medical/exam/${visitId}`)
  }
}

const statusChoices: Array<{ value: 'all' | QueueStatus; label: string }> = [
  { value: 'all', label: 'Semua' },
  { value: 'menunggu', label: 'Menunggu' },
  { value: 'diproses', label: 'Diperiksa' },
  { value: 'selesai', label: 'Selesai' },
  { value: 'batal', label: 'Batal' },
]
</script>

<template>
  <div class="space-y-4">
    <!-- Header -->
    <div class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
      <div>
        <h1 class="text-2xl font-semibold tracking-tight">Antrean Klinik</h1>
        <p class="text-sm text-muted-foreground">
          Triage, penugasan dokter, dan pembukaan pemeriksaan SOAP — {{ activeBranch.name }}.
        </p>
      </div>
      <div class="flex flex-wrap items-center gap-2">
        <Input v-model="selectedDate" type="date" class="w-auto h-9" />
        <Button variant="outline" size="sm" class="h-9 gap-1.5" :disabled="loading" @click="refreshAll">
          <RefreshCw class="h-4 w-4" :class="loading ? 'animate-spin' : ''" />
          <span>Muat Ulang</span>
        </Button>
        <Button size="sm" class="h-9 gap-1.5" @click="showAddForm = !showAddForm">
          <Plus class="h-4 w-4" />
          <span>{{ showAddForm ? 'Tutup Form' : 'Tambah Antrean' }}</span>
        </Button>
      </div>
    </div>

    <!-- Alerts -->
    <div v-if="errorMsg" class="rounded-md border border-destructive/40 bg-destructive/10 px-4 py-2.5 text-sm text-destructive flex items-center justify-between gap-2">
      <span>{{ errorMsg }}</span>
      <button type="button" @click="errorMsg = ''"><X class="h-4 w-4" /></button>
    </div>
    <div v-if="successMsg" class="rounded-md border border-emerald-500/40 bg-emerald-500/10 px-4 py-2.5 text-sm text-emerald-700 dark:text-emerald-300 flex items-center justify-between gap-2">
      <span>{{ successMsg }}</span>
      <button type="button" @click="successMsg = ''"><X class="h-4 w-4" /></button>
    </div>

    <!-- KPI Cards -->
    <div class="grid grid-cols-2 md:grid-cols-4 gap-3">
      <Card>
        <CardContent class="p-3.5">
          <p class="text-xs text-muted-foreground">Total Antrean</p>
          <p class="text-2xl font-bold mt-0.5">{{ stats.total }}</p>
        </CardContent>
      </Card>
      <Card>
        <CardContent class="p-3.5">
          <p class="text-xs text-muted-foreground">Menunggu</p>
          <p class="text-2xl font-bold text-amber-600 dark:text-amber-400 mt-0.5">{{ stats.waiting }}</p>
        </CardContent>
      </Card>
      <Card>
        <CardContent class="p-3.5">
          <p class="text-xs text-muted-foreground">Diperiksa</p>
          <p class="text-2xl font-bold text-blue-600 dark:text-blue-400 mt-0.5">{{ stats.inProgress }}</p>
        </CardContent>
      </Card>
      <Card>
        <CardContent class="p-3.5">
          <p class="text-xs text-muted-foreground">Selesai</p>
          <p class="text-2xl font-bold text-emerald-600 dark:text-emerald-400 mt-0.5">{{ stats.done }}</p>
        </CardContent>
      </Card>
    </div>

    <!-- Form Tambah Antrean -->
    <Card v-if="showAddForm">
      <CardHeader class="pb-3 border-b border-border">
        <CardTitle class="text-base flex items-center gap-2">
          <Stethoscope class="h-4 w-4" />
          <span>Registrasi Pasien ke Antrean Klinik</span>
        </CardTitle>
      </CardHeader>
      <CardContent class="p-4 space-y-3">
        <div class="grid gap-3 md:grid-cols-2">
          <div class="space-y-1.5">
            <label class="text-xs font-medium">Cari Pasien (Nama / Pemilik / Microchip)</label>
            <Input v-model="petSearch" placeholder="Ketik untuk memfilter daftar pasien..." />
          </div>
          <div class="space-y-1.5">
            <label class="text-xs font-medium">Pilih Pasien *</label>
            <select v-model="formPetId" class="w-full h-9 rounded-md border border-input bg-background px-3 text-sm">
              <option value="">-- Pilih pasien --</option>
              <option v-for="p in filteredPetOptions" :key="p.id" :value="p.id">
                {{ p.name }} ({{ p.species }}) — {{ p.owners?.name || 'Tanpa pemilik' }}
                {{ p.branch_id !== activeBranch.id ? ` [${p.branch_id.toUpperCase()}]` : '' }}
              </option>
            </select>
          </div>
        </div>
        <div class="grid gap-3 md:grid-cols-3">
          <div class="space-y-1.5">
            <label class="text-xs font-medium">Level Triage</label>
            <select v-model="formTriage" class="w-full h-9 rounded-md border border-input bg-background px-3 text-sm">
              <option value="emergency">Darurat (Emergency)</option>
              <option value="urgent">Mendesak (Urgent)</option>
              <option value="standard">Standar (Standard)</option>
              <option value="elective">Terjadwal (Elective)</option>
            </select>
          </div>
          <div class="space-y-1.5">
            <label class="text-xs font-medium">Dokter Penanggung Jawab</label>
            <select v-model="formVetId" class="w-full h-9 rounded-md border border-input bg-background px-3 text-sm">
              <option value="">-- Belum ditentukan --</option>
              <option v-for="v in vets" :key="v.id" :value="v.id">{{ v.name }} ({{ v.role }})</option>
            </select>
          </div>
          <div class="space-y-1.5">
            <label class="text-xs font-medium">Catatan Triage</label>
            <Input v-model="formNotes" placeholder="mis. lemas sejak pagi, alergi..." />
          </div>
        </div>
        <div class="space-y-1.5">
          <label class="text-xs font-medium">Keluhan Utama</label>
          <Input v-model="formComplaint" placeholder="mis. muntah 2x, tidak mau makan, jadwal vaksin..." />
        </div>
        <div class="flex justify-end gap-2 pt-2">
          <Button variant="outline" size="sm" @click="showAddForm = false">Batal</Button>
          <Button size="sm" :disabled="saving || !formPetId" @click="handleSubmitQueue">
            {{ saving ? 'Menyimpan...' : 'Masukkan ke Antrean' }}
          </Button>
        </div>
      </CardContent>
    </Card>

    <!-- Filter Bar -->
    <Card>
      <CardContent class="p-3 flex flex-col md:flex-row gap-2 md:items-center md:justify-between">
        <div class="flex flex-wrap gap-1.5">
          <button
            v-for="ch in statusChoices"
            :key="ch.value"
            type="button"
            class="px-2.5 py-1 rounded-md text-xs font-medium border transition-colors"
            :class="
              statusFilter === ch.value
                ? 'bg-primary text-primary-foreground border-primary'
                : 'bg-background text-muted-foreground border-border hover:text-foreground'
            "
            @click="statusFilter = ch.value"
          >
            {{ ch.label }}
          </button>
        </div>
        <div class="flex flex-col sm:flex-row gap-2">
          <select v-model="triageFilter" class="h-9 rounded-md border border-input bg-background px-2.5 text-xs">
            <option value="all">Semua Triage</option>
            <option value="emergency">Darurat</option>
            <option value="urgent">Mendesak</option>
            <option value="standard">Standar</option>
            <option value="elective">Terjadwal</option>
          </select>
          <div class="relative w-full sm:w-56">
            <Search class="h-3.5 w-3.5 absolute left-2.5 top-2.5 text-muted-foreground" />
            <Input v-model="searchQuery" class="pl-8 h-9 text-xs" placeholder="Cari pasien / keluhan / #" />
          </div>
        </div>
      </CardContent>
    </Card>

    <!-- Tabel / List Antrean -->
    <Card>
      <CardContent class="p-0 overflow-x-auto">
        <div v-if="loading && filteredQueues.length === 0" class="p-8 text-center text-sm text-muted-foreground">
          Memuat antrean klinik...
        </div>
        <div v-else-if="filteredQueues.length === 0" class="p-8 text-center text-sm text-muted-foreground">
          Belum ada antrean klinik pada tanggal ini.
        </div>
        <table v-else class="w-full text-sm">
          <thead class="border-b border-border text-xs text-muted-foreground bg-muted/30">
            <tr>
              <th class="text-left font-medium px-3 py-2.5 w-14">#</th>
              <th class="text-left font-medium px-3 py-2.5">Pasien & Pemilik</th>
              <th class="text-left font-medium px-3 py-2.5">Keluhan & Triage</th>
              <th class="text-left font-medium px-3 py-2.5">Dokter</th>
              <th class="text-left font-medium px-3 py-2.5">Status</th>
              <th class="text-right font-medium px-3 py-2.5">Aksi</th>
            </tr>
          </thead>
          <tbody>
            <tr
              v-for="row in filteredQueues"
              :key="row.id"
              class="border-b border-border last:border-0 hover:bg-muted/20"
            >
              <td class="px-3 py-3 font-mono font-bold text-base">#{{ row.queue_number }}</td>
              <td class="px-3 py-3">
                <div class="font-medium">{{ row.pets?.name || '-' }}</div>
                <div class="text-xs text-muted-foreground">
                  {{ row.pets?.species || '-' }} • {{ formatPetAge(row.pets?.dob, row.pets?.age, locale) }}
                </div>
                <div class="text-xs text-muted-foreground">{{ row.pets?.owners?.name || '-' }}</div>
              </td>
              <td class="px-3 py-3 max-w-xs">
                <div class="flex items-center gap-1.5 mb-1">
                  <span
                    class="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-semibold border"
                    :class="getTriageBadgeClass(row.triage_level)"
                  >
                    {{ getTriageLabel(row.triage_level, locale) }}
                  </span>
                </div>
                <p class="text-xs text-foreground line-clamp-2">{{ row.complaint || '-' }}</p>
                <p v-if="row.triage_notes" class="text-[11px] text-muted-foreground mt-0.5">{{ row.triage_notes }}</p>
              </td>
              <td class="px-3 py-3">
                <select
                  :value="row.assigned_vet_id || ''"
                  class="h-8 rounded-md border border-input bg-background px-2 text-xs max-w-[160px]"
                  @change="updateQueueRow(row.id, { assigned_vet_id: ($event.target as HTMLSelectElement).value || null })"
                >
                  <option value="">Belum ditunjuk</option>
                  <option v-for="v in vets" :key="v.id" :value="v.id">{{ v.name }}</option>
                </select>
                <p class="text-[11px] text-muted-foreground mt-0.5 md:hidden">{{ getVetName(row.assigned_vet_id) }}</p>
              </td>
              <td class="px-3 py-3">
                <span
                  class="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium border whitespace-nowrap"
                  :class="getQueueStatusBadgeClass(row.status)"
                >
                  {{ getQueueStatusLabel(row.status, locale) }}
                </span>
              </td>
              <td class="px-3 py-3 text-right">
                <div class="inline-flex items-center gap-1.5 justify-end">
                  <Button
                    v-if="row.status !== 'batal'"
                    size="sm"
                    class="h-8 gap-1 text-xs"
                    :disabled="startingQueueId === row.id"
                    @click="handleStartExam(row)"
                  >
                    <Play class="h-3.5 w-3.5" />
                    <span>{{ row.status === 'diproses' || row.status === 'selesai' ? 'Buka SOAP' : 'Periksa' }}</span>
                  </Button>
                  <Button
                    v-if="row.status === 'diproses'"
                    variant="outline"
                    size="icon"
                    class="h-8 w-8 text-emerald-600"
                    title="Tandai Selesai"
                    @click="updateQueueRow(row.id, { status: 'selesai' })"
                  >
                    <CheckCircle2 class="h-4 w-4" />
                  </Button>
                  <Button
                    v-if="row.status === 'menunggu'"
                    variant="ghost"
                    size="icon"
                    class="h-8 w-8 text-destructive"
                    title="Batalkan"
                    @click="updateQueueRow(row.id, { status: 'batal' })"
                  >
                    <Ban class="h-4 w-4" />
                  </Button>
                </div>
              </td>
            </tr>
          </tbody>
        </table>
      </CardContent>
    </Card>
  </div>
</template>
