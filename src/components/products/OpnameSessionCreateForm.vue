<script setup lang="ts">
import { ref, watch } from 'vue'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import type { ScopeType } from '@/types/opname'

const props = defineProps<{
  branchName: string
  defaultOperator: string
  creating: boolean
}>()

const emit = defineEmits<{
  (e: 'cancel'): void
  (e: 'submit', payload: { scope: ScopeType; operator: string; notes: string }): void
}>()

const scope = ref<ScopeType>('all')
const operator = ref(props.defaultOperator || 'staff')
const notes = ref('')

watch(
  () => props.defaultOperator,
  (val) => {
    operator.value = val || 'staff'
  },
  { immediate: true }
)

const onSubmit = () => {
  emit('submit', {
    scope: scope.value,
    operator: operator.value.trim() || 'staff',
    notes: notes.value,
  })
}
</script>

<template>
  <form @submit.prevent="onSubmit" class="max-w-md mx-auto py-6 space-y-4">
    <div class="rounded-md bg-muted/50 px-3 py-2 text-xs text-muted-foreground">
      Sesi opname akan dibuat khusus untuk outlet
      <strong class="text-foreground">{{ branchName }}</strong>.
    </div>

    <div class="space-y-1">
      <label class="text-xs font-medium">Cakupan Opname</label>
      <select
        v-model="scope"
        class="w-full h-9 rounded-md border border-input bg-background px-3 text-sm"
      >
        <option value="all">Semua (Produk Retail + Obat Klinik)</option>
        <option value="retail">Produk Retail Saja</option>
        <option value="medicine">Obat Klinik Saja</option>
      </select>
    </div>

    <div class="space-y-1">
      <label class="text-xs font-medium">Nama Petugas</label>
      <Input v-model="operator" required placeholder="Contoh: Rina / Owner" />
    </div>

    <div class="space-y-1">
      <label class="text-xs font-medium">Catatan Sesi (opsional)</label>
      <Input v-model="notes" placeholder="Contoh: Opname Rak Depan Akhir Bulan" />
    </div>

    <div class="flex justify-end gap-2 pt-2">
      <Button type="button" variant="outline" @click="emit('cancel')">Batal</Button>
      <Button type="submit" :disabled="creating">
        {{ creating ? 'Membuat...' : 'Mulai Sesi Opname' }}
      </Button>
    </div>
  </form>
</template>