<script setup lang="ts">
import { ref, computed, watch } from 'vue'
import { supabase } from '@/lib/supabase'
import { invalidateCache } from '@/lib/globalCache'
import { useActiveBranch } from '@/composables/useActiveBranch'
import type { RetailProduct, ClinicMedicine } from '@/types/database'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { X } from 'lucide-vue-next'

const props = withDefaults(
  defineProps<{
    open: boolean
    itemType: 'retail' | 'medicine'
    item: RetailProduct | ClinicMedicine | null
    defaultOperator?: string
  }>(),
  {
    defaultOperator: 'staff',
  }
)

const emit = defineEmits<{
  (e: 'close'): void
  (e: 'saved', msg: string): void
  (e: 'error', msg: string): void
}>()

const { activeBranchId, activeBranch } = useActiveBranch()

const saving = ref(false)
const physicalStock = ref(0)
const movementType = ref<'opname_adjustment' | 'restock' | 'damage' | 'return'>('opname_adjustment')
const note = ref('')
const operatorName = ref('staff')

const unitLabel = computed(() => {
  if (!props.item) return ''
  return props.itemType === 'retail'
    ? (props.item as RetailProduct).unit
    : (props.item as ClinicMedicine).base_unit
})

const stockBefore = computed(() => Number(props.item?.current_stock || 0))
const qtyDiff = computed(() => Number((Number(physicalStock.value || 0) - stockBefore.value).toFixed(2)))

watch(
  () => [props.open, props.item],
  () => {
    if (!props.open || !props.item) return
    physicalStock.value = Number(props.item.current_stock || 0)
    movementType.value = 'opname_adjustment'
    note.value = ''
    operatorName.value = props.defaultOperator || 'staff'
  },
  { immediate: true }
)

const submitOpname = async () => {
  if (!props.item) return
  const newStock = Math.max(0, Number(physicalStock.value))

  if (props.itemType === 'retail' && !Number.isInteger(newStock)) {
    emit('error', 'Stok produk retail harus berupa bilangan bulat.')
    return
  }

  if (qtyDiff.value !== 0 && movementType.value === 'opname_adjustment' && !note.value.trim()) {
    emit('error', 'Isi alasan/catatan untuk penyesuaian stok yang berselisih.')
    return
  }

  const branch = activeBranchId.value
  saving.value = true
  try {
    const { error } = await supabase.rpc('adjust_single_stock', {
      p_item_type: props.itemType,
      p_reference_id: props.item.id,
      p_physical_stock: newStock,
      p_movement_type: movementType.value,
      p_reference_note: note.value.trim() || null,
      p_created_by: operatorName.value.trim() || 'staff',
      p_branch_id: branch,
    })
    if (error) throw error

    invalidateCache(`products:${branch}:catalog`)
    emit('saved', `Stok "${props.item.name}" diperbarui (${stockBefore.value} -> ${newStock} ${unitLabel.value}).`)
    emit('close')
  } catch (err: any) {
    emit('error', err.message || 'Gagal menyimpan penyesuaian stok')
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <div v-if="open && item" class="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
    <Card class="w-full max-w-sm bg-background border-border">
      <CardHeader class="flex flex-row items-start justify-between pb-3">
        <div>
          <CardTitle class="text-base">Penyesuaian Stok Cepat</CardTitle>
          <p class="text-[11px] text-muted-foreground mt-0.5">Outlet: {{ activeBranch.name }}</p>
        </div>
        <button type="button" @click="emit('close')"><X class="h-4 w-4" /></button>
      </CardHeader>
      <CardContent>
        <form @submit.prevent="submitOpname" class="space-y-4">
          <div class="rounded-md bg-muted/60 p-3 text-xs space-y-1">
            <p class="font-semibold text-sm text-foreground">{{ item.name }}</p>
            <p class="text-muted-foreground">
              Stok di sistem: <strong class="text-foreground">{{ stockBefore }} {{ unitLabel }}</strong>
            </p>
          </div>

          <div class="space-y-1">
            <label class="text-xs font-medium">Jenis Perubahan</label>
            <select v-model="movementType" class="w-full h-9 rounded-md border border-input bg-background px-3 text-sm">
              <option value="opname_adjustment">Hasil Stock Opname</option>
              <option value="restock">Barang Masuk (Restock)</option>
              <option value="damage">Barang Rusak / Expired</option>
              <option value="return">Retur</option>
            </select>
          </div>

          <div class="space-y-1">
            <label class="text-xs font-medium">Stok Fisik Baru ({{ unitLabel }})</label>
            <Input
              v-model.number="physicalStock"
              type="number"
              :step="itemType === 'medicine' ? '0.01' : '1'"
              min="0"
              required
            />
            <p
              class="text-[11px]"
              :class="qtyDiff < 0 ? 'text-destructive' : qtyDiff > 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-muted-foreground'"
            >
              Selisih: {{ qtyDiff > 0 ? `+${qtyDiff}` : qtyDiff }} {{ unitLabel }}
            </p>
          </div>

          <div class="space-y-1">
            <label class="text-xs font-medium">
              Alasan / Catatan {{ qtyDiff !== 0 && movementType === 'opname_adjustment' ? '*' : '(opsional)' }}
            </label>
            <Input v-model="note" placeholder="Contoh: Kemasan robek, salah input, bonus supplier" />
          </div>

          <div class="space-y-1">
            <label class="text-xs font-medium">Dicatat Oleh</label>
            <Input v-model="operatorName" placeholder="staff" required />
          </div>

          <div class="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" @click="emit('close')">Batal</Button>
            <Button type="submit" :disabled="saving">{{ saving ? 'Menyimpan...' : 'Simpan Atomik' }}</Button>
          </div>
        </form>
      </CardContent>
    </Card>
  </div>
</template>