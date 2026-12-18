<script setup lang="ts">
import { ref, watch } from 'vue'
import { supabase } from '@/lib/supabase'
import type { RetailProduct, ClinicMedicine, ServiceItem } from '@/types/database'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { X } from 'lucide-vue-next'

type TabKey = 'retail' | 'medicine' | 'service'

const props = defineProps<{
  open: boolean
  activeTab: TabKey
  editingItem: RetailProduct | ClinicMedicine | ServiceItem | null
}>()

const emit = defineEmits<{
  (e: 'close'): void
  (e: 'saved'): void
  (e: 'error', msg: string): void
}>()

const saving = ref(false)

const retailForm = ref({
  sku: '',
  name: '',
  category: 'food',
  unit: 'pcs',
  current_stock: 0,
  min_stock: 0,
  cost_price: 0,
  selling_price: 0,
  is_active: true,
})

const medicineForm = ref({
  name: '',
  base_unit: 'ml',
  current_stock: 0,
  min_stock: 0,
  unit_price: 0,
  expiry_date: '',
})

const serviceForm = ref({
  category: 'clinic' as 'clinic' | 'grooming' | 'hotel',
  name: '',
  price: 0,
  is_active: true,
})

watch(
  () => [props.open, props.editingItem, props.activeTab],
  () => {
    if (!props.open) return
    if (props.activeTab === 'retail') {
      const item = props.editingItem as RetailProduct | null
      retailForm.value = item
        ? {
            sku: item.sku ?? '',
            name: item.name,
            category: item.category,
            unit: item.unit,
            current_stock: item.current_stock,
            min_stock: item.min_stock,
            cost_price: item.cost_price,
            selling_price: item.selling_price,
            is_active: item.is_active,
          }
        : { sku: '', name: '', category: 'food', unit: 'pcs', current_stock: 0, min_stock: 0, cost_price: 0, selling_price: 0, is_active: true }
    } else if (props.activeTab === 'medicine') {
      const item = props.editingItem as ClinicMedicine | null
      medicineForm.value = item
        ? {
            name: item.name,
            base_unit: item.base_unit,
            current_stock: item.current_stock,
            min_stock: item.min_stock,
            unit_price: item.unit_price,
            expiry_date: item.expiry_date ?? '',
          }
        : { name: '', base_unit: 'ml', current_stock: 0, min_stock: 0, unit_price: 0, expiry_date: '' }
    } else {
      const item = props.editingItem as ServiceItem | null
      serviceForm.value = item
        ? { category: item.category, name: item.name, price: item.price, is_active: item.is_active }
        : { category: 'clinic', name: '', price: 0, is_active: true }
    }
  },
  { immediate: true }
)

const saveItem = async () => {
  saving.value = true
  try {
    const id = props.editingItem?.id
    if (props.activeTab === 'retail') {
      const payload = { ...retailForm.value, sku: retailForm.value.sku.trim() || null }
      const { error } = id
        ? await supabase.from('retail_products').update(payload).eq('id', id)
        : await supabase.from('retail_products').insert(payload)
      if (error) throw error
    } else if (props.activeTab === 'medicine') {
      const payload = { ...medicineForm.value, expiry_date: medicineForm.value.expiry_date || null }
      const { error } = id
        ? await supabase.from('clinic_medicines').update(payload).eq('id', id)
        : await supabase.from('clinic_medicines').insert(payload)
      if (error) throw error
    } else {
      const { error } = id
        ? await supabase.from('services').update({ ...serviceForm.value }).eq('id', id)
        : await supabase.from('services').insert({ ...serviceForm.value })
      if (error) throw error
    }
    emit('saved')
    emit('close')
  } catch (err: any) {
    emit('error', err.message || 'Gagal menyimpan data')
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <div v-if="open" class="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
    <Card class="w-full max-w-md bg-background border-border">
      <CardHeader class="flex flex-row items-center justify-between pb-3">
        <CardTitle class="text-base">
          {{ editingItem ? 'Edit' : 'Tambah' }}
          {{ activeTab === 'retail' ? 'Produk Retail' : activeTab === 'medicine' ? 'Obat Klinik' : 'Jasa / Service' }}
        </CardTitle>
        <button @click="emit('close')"><X class="h-4 w-4" /></button>
      </CardHeader>
      <CardContent>
        <form @submit.prevent="saveItem" class="space-y-4">
          <template v-if="activeTab === 'retail'">
            <div class="grid grid-cols-2 gap-3">
              <div class="space-y-1">
                <label class="text-xs font-medium">SKU (opsional)</label>
                <Input v-model="retailForm.sku" placeholder="RTL-0001" />
              </div>
              <div class="space-y-1">
                <label class="text-xs font-medium">Kategori</label>
                <select v-model="retailForm.category" class="w-full h-9 rounded-md border border-input bg-background px-3 text-sm">
                  <option value="food">Food</option>
                  <option value="litter">Litter</option>
                  <option value="vitamin">Vitamin</option>
                  <option value="accessories">Accessories</option>
                </select>
              </div>
            </div>
            <div class="space-y-1">
              <label class="text-xs font-medium">Nama Produk</label>
              <Input v-model="retailForm.name" required placeholder="Royal Canin Kitten 2kg" />
            </div>
            <div class="grid grid-cols-3 gap-3">
              <div class="space-y-1">
                <label class="text-xs font-medium">Satuan</label>
                <Input v-model="retailForm.unit" required placeholder="pcs" />
              </div>
              <div class="space-y-1">
                <label class="text-xs font-medium">Stok</label>
                <Input v-model.number="retailForm.current_stock" type="number" step="1" required />
              </div>
              <div class="space-y-1">
                <label class="text-xs font-medium">Min Stok</label>
                <Input v-model.number="retailForm.min_stock" type="number" step="1" required />
              </div>
            </div>
            <div class="grid grid-cols-2 gap-3">
              <div class="space-y-1">
                <label class="text-xs font-medium">Harga Modal</label>
                <Input v-model.number="retailForm.cost_price" type="number" step="100" required />
              </div>
              <div class="space-y-1">
                <label class="text-xs font-medium">Harga Jual</label>
                <Input v-model.number="retailForm.selling_price" type="number" step="100" required />
              </div>
            </div>
          </template>

          <template v-else-if="activeTab === 'medicine'">
            <div class="space-y-1">
              <label class="text-xs font-medium">Nama Obat</label>
              <Input v-model="medicineForm.name" required placeholder="Amoxicillin Inj" />
            </div>
            <div class="grid grid-cols-3 gap-3">
              <div class="space-y-1">
                <label class="text-xs font-medium">Satuan Dasar</label>
                <Input v-model="medicineForm.base_unit" required placeholder="ml / tab" />
              </div>
              <div class="space-y-1">
                <label class="text-xs font-medium">Stok (desimal)</label>
                <Input v-model.number="medicineForm.current_stock" type="number" step="0.01" required />
              </div>
              <div class="space-y-1">
                <label class="text-xs font-medium">Min Stok</label>
                <Input v-model.number="medicineForm.min_stock" type="number" step="0.01" required />
              </div>
            </div>
            <div class="grid grid-cols-2 gap-3">
              <div class="space-y-1">
                <label class="text-xs font-medium">Harga per Satuan</label>
                <Input v-model.number="medicineForm.unit_price" type="number" step="100" required />
              </div>
              <div class="space-y-1">
                <label class="text-xs font-medium">Expired Date</label>
                <Input v-model="medicineForm.expiry_date" type="date" />
              </div>
            </div>
          </template>

          <template v-else>
            <div class="space-y-1">
              <label class="text-xs font-medium">Kategori</label>
              <select v-model="serviceForm.category" class="w-full h-9 rounded-md border border-input bg-background px-3 text-sm">
                <option value="clinic">Clinic</option>
                <option value="grooming">Grooming</option>
                <option value="hotel">Hotel</option>
              </select>
            </div>
            <div class="space-y-1">
              <label class="text-xs font-medium">Nama Jasa</label>
              <Input v-model="serviceForm.name" required placeholder="Full Grooming Cat" />
            </div>
            <div class="space-y-1">
              <label class="text-xs font-medium">Harga</label>
              <Input v-model.number="serviceForm.price" type="number" step="1000" required />
            </div>
          </template>

          <div class="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" @click="emit('close')">Batal</Button>
            <Button type="submit" :disabled="saving">{{ saving ? 'Menyimpan...' : 'Simpan' }}</Button>
          </div>
        </form>
      </CardContent>
    </Card>
  </div>
</template>
