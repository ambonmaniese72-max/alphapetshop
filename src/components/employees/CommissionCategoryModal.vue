<script setup lang="ts">
import { reactive, ref } from 'vue'
import { Pencil, Trash2, X } from 'lucide-vue-next'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import type { CommissionCategoryItem } from '@/types/commission'

const props = defineProps<{
  branchName: string
  categories: CommissionCategoryItem[]
  categoryTableReady: boolean
  saving: boolean
  saveCategory: (payload: {
    id: string | null
    label: string
    default_rate: number | null
  }) => Promise<void>
  deleteCategory: (cat: CommissionCategoryItem) => Promise<void>
}>()

const emit = defineEmits<{
  close: []
}>()

const catErrorMsg = ref('')
const catForm = reactive({
  id: null as string | null,
  label: '',
  default_rate: '' as string | number,
})

const resetCatForm = () => {
  catForm.id = null
  catForm.label = ''
  catForm.default_rate = ''
  catErrorMsg.value = ''
}

const editCategoryItem = (cat: CommissionCategoryItem) => {
  catErrorMsg.value = ''
  if (!cat.id) {
    catErrorMsg.value =
      'Tabel commission_categories belum dibuat di Supabase. Jalankan SQL kategori terlebih dahulu.'
    return
  }
  catForm.id = cat.id
  catForm.label = cat.label
  catForm.default_rate = cat.default_rate ?? ''
}

const submitCategoryForm = async () => {
  catErrorMsg.value = ''
  const label = catForm.label.trim()
  if (!label) {
    catErrorMsg.value = 'Nama kategori wajib diisi.'
    return
  }
  const rateRaw = String(catForm.default_rate ?? '').trim()
  const rateVal = rateRaw === '' ? null : Number(rateRaw)
  if (rateVal !== null && (!Number.isFinite(rateVal) || rateVal < 0)) {
    catErrorMsg.value = 'Rate default harus berupa angka >= 0.'
    return
  }
  try {
    await props.saveCategory({
      id: catForm.id,
      label,
      default_rate: rateVal,
    })
    resetCatForm()
  } catch (err: any) {
    catErrorMsg.value = err?.message || 'Gagal menyimpan kategori.'
  }
}

const onDeleteCategory = async (cat: CommissionCategoryItem) => {
  catErrorMsg.value = ''
  if (
    !window.confirm(
      `Hapus kategori "${cat.label}" dari ${props.branchName}? Data komisi lama tetap aman.`
    )
  ) {
    return
  }
  try {
    await props.deleteCategory(cat)
    if (catForm.id === cat.id) resetCatForm()
  } catch (err: any) {
    catErrorMsg.value = err?.message || 'Gagal menghapus kategori.'
  }
}
</script>

<template>
  <div
    class="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 p-4"
    @click.self="emit('close')"
  >
    <div
      class="w-full max-w-md max-h-[85vh] flex flex-col rounded-lg border border-border bg-background shadow-xl"
    >
      <div class="flex items-center justify-between border-b border-border p-4">
        <div>
          <h3 class="text-base font-semibold">Kelola Kategori Komisi</h3>
          <p class="text-xs text-muted-foreground">Outlet: {{ branchName }}</p>
        </div>
        <button
          type="button"
          class="rounded p-1 text-muted-foreground hover:bg-muted"
          @click="emit('close')"
        >
          <X class="h-4 w-4" />
        </button>
      </div>

      <div class="overflow-y-auto p-4 space-y-4 text-xs">
        <div
          v-if="!categoryTableReady"
          class="rounded-md border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-[11px] text-amber-700 dark:text-amber-300"
        >
          Tabel <code>commission_categories</code> belum tersedia di Supabase.
          Jalankan SQL pembuatan tabel terlebih dahulu agar perubahan kategori
          bisa disimpan.
        </div>

        <div
          v-if="catErrorMsg"
          class="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-[11px] text-destructive"
        >
          {{ catErrorMsg }}
        </div>

        <form
          class="rounded-md border border-border p-3 space-y-2.5"
          @submit.prevent="submitCategoryForm"
        >
          <p class="font-medium">
            {{ catForm.id ? 'Edit Kategori' : 'Tambah Kategori Baru' }}
          </p>
          <div class="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <label class="sm:col-span-2 space-y-1">
              <span class="text-[11px] text-muted-foreground">
                Nama Kategori *
              </span>
              <Input
                v-model="catForm.label"
                class="h-8 text-xs"
                placeholder="cth: Antar Jemput, Vaksin"
                required
              />
            </label>
            <label class="space-y-1">
              <span class="text-[11px] text-muted-foreground">
                Rate Default (%)
              </span>
              <Input
                v-model="catForm.default_rate"
                class="h-8 text-xs"
                min="0"
                placeholder="opsional"
                step="0.01"
                type="number"
              />
            </label>
          </div>
          <div class="flex justify-end gap-2">
            <Button
              v-if="catForm.id"
              size="sm"
              type="button"
              variant="outline"
              class="h-7 text-xs"
              @click="resetCatForm"
            >
              Batal Edit
            </Button>
            <Button :disabled="saving" size="sm" type="submit" class="h-7 text-xs">
              {{
                saving
                  ? 'Menyimpan...'
                  : catForm.id
                    ? 'Simpan Kategori'
                    : 'Tambah Kategori'
              }}
            </Button>
          </div>
        </form>

        <div class="divide-y divide-border rounded-md border border-border">
          <div
            v-for="cat in categories"
            :key="cat.code"
            class="flex items-center justify-between gap-2 px-3 py-2"
          >
            <div class="min-w-0">
              <div class="flex items-center gap-1.5 flex-wrap">
                <span class="font-medium">{{ cat.label }}</span>
                <span
                  class="rounded bg-muted px-1.5 py-0.5 text-[10px] text-muted-foreground"
                >
                  {{ cat.code }}
                </span>
                <span
                  v-if="cat.code === 'ongkir'"
                  class="rounded bg-sky-500/15 px-1.5 py-0.5 text-[10px] text-sky-700 dark:text-sky-300"
                >
                  Kalkulator km
                </span>
              </div>
              <p class="text-[11px] text-muted-foreground">
                Rate default:
                {{ cat.default_rate !== null ? `${cat.default_rate}%` : 'manual' }}
              </p>
            </div>
            <div class="flex items-center gap-1 shrink-0">
              <button
                type="button"
                class="rounded p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground"
                title="Edit kategori"
                @click="editCategoryItem(cat)"
              >
                <Pencil class="h-3.5 w-3.5" />
              </button>
              <button
                v-if="cat.code !== 'ongkir'"
                type="button"
                class="rounded p-1.5 text-destructive/80 hover:bg-destructive/10 hover:text-destructive"
                title="Hapus kategori"
                @click="onDeleteCategory(cat)"
              >
                <Trash2 class="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </div>
      </div>

      <div class="flex justify-end border-t border-border p-3">
        <Button size="sm" variant="outline" @click="emit('close')">Tutup</Button>
      </div>
    </div>
  </div>
</template>