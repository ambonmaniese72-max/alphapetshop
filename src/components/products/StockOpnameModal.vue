<script setup lang="ts">
import { ref, computed, watch } from 'vue'
import { supabase } from '@/lib/supabase'
import type { RetailProduct, ClinicMedicine } from '@/types/database'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { X } from 'lucide-vue-next'

const props = defineProps<{
  open: boolean
  itemType: 'retail' | 'medicine'
  item: RetailProduct | ClinicMedicine | null
}>()

const emit = defineEmits<{
  (e: 'close'): void
  (e: 'saved'): void
  (e: 'error', msg: string): void
}>()

const saving = ref(false)
const physicalStock = ref(0)
const movementType = ref<'opname_adjustment' | 'restock' | 'damage' | 'return'>('opname_adjustment')
const note = ref('')

const unitLabel = computed(() => {
  if (!props.item) return ''
  return props.itemType === 'retail'
    ? (props.item as RetailProduct).unit
    : (props.item as ClinicMedicine).base_unit
})

const stockBefore = computed(() => Number(props.item?.current_stock || 0))
const qtyDiff = computed(() => Number((physicalStock.value - stockBefore.value).toFixed(2)))

watch(
  () => [props.open, props.item],
  () => {
    if (!props.open || !props.item) return
    physicalStock.value = Number(props.item.current_stock || 0)
    movementType.value = 'opname_adjustment'
    note.value = ''
  },
  { immediate: true }
)

const submitOpname = async () => {
  if (!props.item) return
  saving.value = true
  try {
    const table = props.itemType === 'retail' ? 'retail_products' : 'clinic_medicines'
    const newStock = Math.max(0, Number(physicalStock.value))

    const { error: updErr } = await supabase
      .from(table)
      .update({ current_stock: newStock })
      .eq('id', props.item.id)
    if (updErr) throw updErr

    const { error: logErr } = await supabase.from('stock_movements').insert({
      item_type: props.itemType,
      reference_id: props.item.id,
      movement_type: movementType.value,
      qty_change: qtyDiff.value,
      stock_before: stockBefore.value,
      stock_after: newStock,
      reference_note: note.value.trim() || `Opname ${new Date().toLocaleDateString('id-ID')}`,
      created_by: 'staff',
    })
    if (logErr) throw logErr

    emit('saved')
    emit('close')
  } catch (err: any) {
    emit('error', err.message || 'Gagal menyimpan stock opname')
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <div v-if="open && item" class="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
    <Card class="w-full max-w-sm bg-background border-border">
      <CardHeader class="flex flex-row items-center justify-between pb-3">
        <CardTitle class="text-base">Stock Opname / Penyesuaian</CardTitle>
        <button @click="emit('close')"><X class="h-4 w-4" /></button>
      </CardHeader>
      <CardContent>
        <form @submit.prevent="submitOpname" class="space-y-4">
          <div class="rounded-md bg-muted/60 p-3 text-xs space-y-1">
            <p class="font-semibold text-sm text-foreground">{{ item.name }}</p>
            <p class="text-muted-foreground">Stok di sistem: <strong class="text-foreground">{{ stockBefore }} {{ unitLabel }}</strong></p>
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
            <Input v-model.number="physicalStock" type="number" :step="itemType === 'medicine' ? '0.01' : '1'" min="0" required />
            <p class="text-[11px]" :class="qtyDiff < 0 ? 'text-destructive' : qtyDiff > 0 ? 'text-primary' : 'text-muted-foreground'">
              Selisih: {{ qtyDiff > 0 ? `+${qtyDiff}` : qtyDiff }} {{ unitLabel }}
            </p>
          </div>

          <div class="space-y-1">
            <label class="text-xs font-medium">Catatan (opsional)</label>
            <Input v-model="note" placeholder="Contoh: Opname rak depan" />
          </div>

          <div class="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" @click="emit('close')">Batal</Button>
            <Button type="submit" :disabled="saving">{{ saving ? 'Menyimpan...' : 'Simpan Opname' }}</Button>
          </div>
        </form>
      </CardContent>
    </Card>
  </div>
</template>
