<script setup lang="ts">
import { useRouter } from 'vue-router'
import { RefreshCw, Search, Lock, Eye, ArrowRight } from 'lucide-vue-next'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Card, CardContent } from '@/components/ui/card'
import { useMedicalHistory } from '@/composables/useMedicalHistory'
import { useI18n } from '@/composables/useI18n'
import { formatPetAge, getVisitStatusLabel, getVisitTypeLabel } from '@/utils/medical'

const router = useRouter()
const { locale } = useI18n()
const {
  branches,
  searchQuery,
  branchFilter,
  vetFilter,
  dateFrom,
  dateTo,
  loading,
  errorMsg,
  filteredVisits,
  vets,
  getVetName,
  getBranchLabel,
  isForeignBranch,
  refreshAll,
} = useMedicalHistory()

const openVisit = (id: string) => {
  router.push(`/medical/exam/${id}`)
}
</script>

<template>
  <div class="space-y-4">
    <div class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
      <div>
        <h1 class="text-2xl font-semibold tracking-tight">Riwayat RME</h1>
        <p class="text-sm text-muted-foreground">
          Akses lintas cabang untuk riwayat pemeriksaan. Kunjungan cabang lain otomatis terbuka dalam mode <strong>baca saja (read-only)</strong>.
        </p>
      </div>
      <Button variant="outline" size="sm" class="h-9 gap-1.5 w-fit" :disabled="loading" @click="refreshAll">
        <RefreshCw class="h-4 w-4" :class="loading ? 'animate-spin' : ''" />
        <span>Muat Ulang</span>
      </Button>
    </div>

    <div v-if="errorMsg" class="rounded-md border border-destructive/40 bg-destructive/10 px-4 py-2.5 text-sm text-destructive">
      {{ errorMsg }}
    </div>

    <!-- Filters -->
    <Card>
      <CardContent class="p-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
        <div class="relative lg:col-span-2">
          <Search class="h-3.5 w-3.5 absolute left-2.5 top-2.5 text-muted-foreground" />
          <Input v-model="searchQuery" class="pl-8 h-9 text-xs" placeholder="Cari pasien, pemilik, microchip, kode, diagnosis..." />
        </div>
        <select v-model="branchFilter" class="h-9 rounded-md border border-input bg-background px-2.5 text-xs">
          <option value="all">Semua Cabang</option>
          <option v-for="b in branches" :key="b.id" :value="b.id">{{ b.name }}</option>
        </select>
        <select v-model="vetFilter" class="h-9 rounded-md border border-input bg-background px-2.5 text-xs">
          <option value="all">Semua Dokter</option>
          <option v-for="v in vets" :key="v.id" :value="v.id">{{ v.name }}</option>
        </select>
        <div class="flex gap-1.5 items-center">
          <Input v-model="dateFrom" type="date" class="h-9 text-xs px-2" />
          <span class="text-xs text-muted-foreground">-</span>
          <Input v-model="dateTo" type="date" class="h-9 text-xs px-2" />
        </div>
      </CardContent>
    </Card>

    <!-- Table -->
    <Card>
      <CardContent class="p-0 overflow-x-auto">
        <div v-if="loading && filteredVisits.length === 0" class="p-8 text-center text-sm text-muted-foreground">
          Memuat riwayat RME...
        </div>
        <div v-else-if="filteredVisits.length === 0" class="p-8 text-center text-sm text-muted-foreground">
          Tidak ada kunjungan yang sesuai filter.
        </div>
        <table v-else class="w-full text-sm">
          <thead class="border-b border-border text-xs text-muted-foreground bg-muted/30">
            <tr>
              <th class="text-left font-medium px-3 py-2.5">Tanggal / Kode</th>
              <th class="text-left font-medium px-3 py-2.5">Cabang</th>
              <th class="text-left font-medium px-3 py-2.5">Pasien & Pemilik</th>
              <th class="text-left font-medium px-3 py-2.5">Dokter / Tipe</th>
              <th class="text-left font-medium px-3 py-2.5">Diagnosis</th>
              <th class="text-left font-medium px-3 py-2.5">Status</th>
              <th class="text-right font-medium px-3 py-2.5">Aksi</th>
            </tr>
          </thead>
          <tbody>
            <tr
              v-for="v in filteredVisits"
              :key="v.id"
              class="border-b border-border last:border-0 hover:bg-muted/20 cursor-pointer"
              @click="openVisit(v.id)"
            >
              <td class="px-3 py-3 whitespace-nowrap">
                <div class="text-xs font-medium">{{ new Date(v.check_in_at).toLocaleString('id-ID') }}</div>
                <div class="text-[11px] font-mono text-muted-foreground">{{ v.visit_number || v.id.slice(0, 8).toUpperCase() }}</div>
              </td>
              <td class="px-3 py-3 whitespace-nowrap">
                <span
                  class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium border"
                  :class="
                    isForeignBranch(v.branch_id)
                      ? 'bg-amber-100 text-amber-800 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-900'
                      : 'bg-secondary text-secondary-foreground border-border'
                  "
                >
                  <Eye v-if="isForeignBranch(v.branch_id)" class="h-3 w-3" />
                  <span>{{ getBranchLabel(v.branch_id) }}</span>
                </span>
              </td>
              <td class="px-3 py-3">
                <div class="font-medium">{{ v.pets?.name || '-' }}</div>
                <div class="text-xs text-muted-foreground">
                  {{ v.pets?.species || '-' }} • {{ formatPetAge(v.pets?.dob, v.pets?.age, locale) }}
                </div>
                <div class="text-xs text-muted-foreground">{{ v.pets?.owners?.name || '-' }}</div>
              </td>
              <td class="px-3 py-3">
                <div class="text-xs font-medium">{{ getVetName(v.vet_staff_id) }}</div>
                <div class="text-[11px] text-muted-foreground">{{ getVisitTypeLabel(v.visit_type, locale) }}</div>
              </td>
              <td class="px-3 py-3 max-w-xs">
                <p class="text-xs line-clamp-2">{{ v.diagnosis || v.chief_complaint || '-' }}</p>
              </td>
              <td class="px-3 py-3 whitespace-nowrap">
                <div class="flex items-center gap-1.5">
                  <span class="text-xs capitalize">{{ getVisitStatusLabel(v.status, locale) }}</span>
                  <Lock v-if="v.is_locked" class="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" title="SOAP Terkunci" />
                </div>
              </td>
              <td class="px-3 py-3 text-right whitespace-nowrap" @click.stop>
                <Button variant="outline" size="sm" class="h-8 gap-1 text-xs" @click="openVisit(v.id)">
                  <span>{{ isForeignBranch(v.branch_id) ? 'Lihat' : 'Buka' }}</span>
                  <ArrowRight class="h-3.5 w-3.5" />
                </Button>
              </td>
            </tr>
          </tbody>
        </table>
      </CardContent>
    </Card>
  </div>
</template>
