<script setup lang="ts">
import { ClipboardCheck, Pencil, Trash2 } from 'lucide-vue-next'
import type { ClinicMedicine, RetailProduct, ServiceItem } from '@/types/database'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'

defineProps<{
  activeTab: 'retail' | 'medicine' | 'service'
  branchName: string
  loading: boolean
  total: number
  visibleCount: number
  retailItems: RetailProduct[]
  medicineItems: ClinicMedicine[]
  serviceItems: ServiceItem[]
  formatMoney: (val: number) => string
}>()

const emit = defineEmits<{
  edit: [item: RetailProduct | ClinicMedicine | ServiceItem]
  opname: [item: RetailProduct | ClinicMedicine]
  delete: [id: string]
  loadMore: []
}>()
</script>

<template>
  <Card>
    <CardHeader class="pb-3 flex flex-row items-center justify-between">
      <CardTitle class="text-base">
        {{
          activeTab === 'retail'
            ? 'Retail Products'
            : activeTab === 'medicine'
              ? 'Clinic Medicines'
              : 'Services'
        }}
        <span class="text-xs font-normal text-muted-foreground">
          — {{ branchName }}
        </span>
      </CardTitle>
      <span class="text-xs text-muted-foreground">{{ total }} item</span>
    </CardHeader>

    <CardContent class="p-0 overflow-x-auto">
      <div v-if="loading" class="p-6 text-sm text-muted-foreground">
        Memuat data...
      </div>

      <table v-else-if="activeTab === 'retail'" class="w-full text-sm">
        <thead class="border-b border-border text-muted-foreground">
          <tr>
            <th class="text-left font-medium px-4 py-3">SKU / Barcode</th>
            <th class="text-left font-medium px-4 py-3">Nama</th>
            <th class="text-right font-medium px-4 py-3">Stok</th>
            <th class="text-right font-medium px-4 py-3">Modal</th>
            <th class="text-right font-medium px-4 py-3">Harga Jual</th>
            <th class="text-right font-medium px-4 py-3">Aksi</th>
          </tr>
        </thead>
        <tbody>
          <tr v-if="retailItems.length === 0">
            <td colspan="6" class="px-4 py-8 text-center text-muted-foreground">
              Tidak ada produk di {{ branchName }}.
            </td>
          </tr>
          <tr
            v-for="item in retailItems"
            :key="item.id"
            class="border-b border-border last:border-0 hover:bg-muted/30"
          >
            <td class="px-4 py-3 font-mono text-xs text-muted-foreground">
              <div>{{ item.sku || '-' }}</div>
              <div v-if="(item as any).barcode" class="text-[10px] text-foreground/80">
                {{ (item as any).barcode }}
              </div>
            </td>
            <td class="px-4 py-3 font-medium">{{ item.name }}</td>
            <td
              class="px-4 py-3 text-right"
              :class="
                item.current_stock <= item.min_stock
                  ? 'font-semibold text-amber-600 dark:text-amber-400'
                  : ''
              "
            >
              {{ item.current_stock }} {{ item.unit }}
            </td>
            <td class="px-4 py-3 text-right text-muted-foreground">
              {{ formatMoney(item.cost_price) }}
            </td>
            <td class="px-4 py-3 text-right font-medium">
              {{ formatMoney(item.selling_price) }}
            </td>
            <td class="px-4 py-3 text-right space-x-1 whitespace-nowrap">
              <Button
                variant="outline"
                size="sm"
                class="h-7 text-xs gap-1"
                @click="emit('opname', item)"
              >
                <ClipboardCheck class="h-3.5 w-3.5" />
                <span>Opname</span>
              </Button>
              <Button
                variant="ghost"
                size="icon"
                class="h-7 w-7"
                @click="emit('edit', item)"
              >
                <Pencil class="h-3.5 w-3.5" />
              </Button>
              <Button
                variant="ghost"
                size="icon"
                class="h-7 w-7"
                @click="emit('delete', item.id)"
              >
                <Trash2 class="h-3.5 w-3.5" />
              </Button>
            </td>
          </tr>
        </tbody>
      </table>

      <table v-else-if="activeTab === 'medicine'" class="w-full text-sm">
        <thead class="border-b border-border text-muted-foreground">
          <tr>
            <th class="text-left font-medium px-4 py-3">Nama</th>
            <th class="text-right font-medium px-4 py-3">Stok</th>
            <th class="text-right font-medium px-4 py-3">Harga</th>
            <th class="text-left font-medium px-4 py-3">Expired</th>
            <th class="text-right font-medium px-4 py-3">Aksi</th>
          </tr>
        </thead>
        <tbody>
          <tr v-if="medicineItems.length === 0">
            <td colspan="5" class="px-4 py-8 text-center text-muted-foreground">
              Tidak ada obat di {{ branchName }}.
            </td>
          </tr>
          <tr
            v-for="item in medicineItems"
            :key="item.id"
            class="border-b border-border last:border-0 hover:bg-muted/30"
          >
            <td class="px-4 py-3">
              <div class="font-medium">{{ item.name }}</div>
              <div
                v-if="(item as any).barcode"
                class="font-mono text-[10px] text-muted-foreground"
              >
                {{ (item as any).barcode }}
              </div>
            </td>
            <td
              class="px-4 py-3 text-right"
              :class="
                item.current_stock <= item.min_stock
                  ? 'font-semibold text-amber-600 dark:text-amber-400'
                  : ''
              "
            >
              {{ item.current_stock }} {{ item.base_unit }}
            </td>
            <td class="px-4 py-3 text-right">
              {{ formatMoney(item.unit_price) }}
            </td>
            <td class="px-4 py-3 text-muted-foreground">
              {{ item.expiry_date || '-' }}
            </td>
            <td class="px-4 py-3 text-right space-x-1 whitespace-nowrap">
              <Button
                variant="outline"
                size="sm"
                class="h-7 text-xs gap-1"
                @click="emit('opname', item)"
              >
                <ClipboardCheck class="h-3.5 w-3.5" />
                <span>Opname</span>
              </Button>
              <Button
                variant="ghost"
                size="icon"
                class="h-7 w-7"
                @click="emit('edit', item)"
              >
                <Pencil class="h-3.5 w-3.5" />
              </Button>
              <Button
                variant="ghost"
                size="icon"
                class="h-7 w-7"
                @click="emit('delete', item.id)"
              >
                <Trash2 class="h-3.5 w-3.5" />
              </Button>
            </td>
          </tr>
        </tbody>
      </table>

      <table v-else class="w-full text-sm">
        <thead class="border-b border-border text-muted-foreground">
          <tr>
            <th class="text-left font-medium px-4 py-3">Nama Jasa</th>
            <th class="text-left font-medium px-4 py-3">Kategori</th>
            <th class="text-right font-medium px-4 py-3">Harga</th>
            <th class="text-right font-medium px-4 py-3">Aksi</th>
          </tr>
        </thead>
        <tbody>
          <tr v-if="serviceItems.length === 0">
            <td colspan="4" class="px-4 py-8 text-center text-muted-foreground">
              Tidak ada jasa di {{ branchName }}.
            </td>
          </tr>
          <tr
            v-for="item in serviceItems"
            :key="item.id"
            class="border-b border-border last:border-0 hover:bg-muted/30"
          >
            <td class="px-4 py-3 font-medium">{{ item.name }}</td>
            <td class="px-4 py-3 capitalize text-muted-foreground">
              {{ item.category }}
            </td>
            <td class="px-4 py-3 text-right">{{ formatMoney(item.price) }}</td>
            <td class="px-4 py-3 text-right space-x-1 whitespace-nowrap">
              <Button
                variant="ghost"
                size="icon"
                class="h-7 w-7"
                @click="emit('edit', item)"
              >
                <Pencil class="h-3.5 w-3.5" />
              </Button>
              <Button
                variant="ghost"
                size="icon"
                class="h-7 w-7"
                @click="emit('delete', item.id)"
              >
                <Trash2 class="h-3.5 w-3.5" />
              </Button>
            </td>
          </tr>
        </tbody>
      </table>

      <div
        v-if="visibleCount < total"
        class="flex justify-center py-4 border-t border-border"
      >
        <Button variant="outline" size="sm" @click="emit('loadMore')">
          Tampilkan Lebih Banyak ({{ total - visibleCount }} tersisa)
        </Button>
      </div>
    </CardContent>
  </Card>
</template>