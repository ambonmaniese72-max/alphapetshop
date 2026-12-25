import { ref, type Ref } from 'vue'
import { supabase } from '@/lib/supabase'
import { cachedFetch, getCached, invalidateCache } from '@/lib/globalCache'
import {
  DEFAULT_COMMISSION_CATEGORIES,
  type BranchId,
  type CommissionCategoryItem,
} from '@/types/commission'

const CATEGORY_STALE_MS = 5 * 60_000

const slugifyCategory = (val: string) =>
  (val || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'kategori'

const makeDefaultCategories = (branchId: BranchId): CommissionCategoryItem[] =>
  DEFAULT_COMMISSION_CATEGORIES.map((c) => ({
    id: null,
    branch_id: branchId,
    ...c,
  }))

export function useCommissionCategories(options: {
  branchId: Ref<BranchId>
  saving?: Ref<boolean>
  errorMsg?: Ref<string>
}) {
  const cacheKey = (bid: BranchId) => `commission:categories:${bid}`
  const initialCached = getCached<{ items: CommissionCategoryItem[]; ready: boolean }>(
    cacheKey(options.branchId.value)
  )

  const categories = ref<CommissionCategoryItem[]>(
    initialCached?.items ?? makeDefaultCategories(options.branchId.value)
  )
  const categoryTableReady = ref(initialCached?.ready ?? true)
  const saving = options.saving ?? ref(false)
  const errorMsg = options.errorMsg ?? ref('')

  const getCategoryLabel = (code: string) => {
    const key = (code || '').trim().toLowerCase()
    if (key === 'pos') return 'POS Kasir'
    const found = categories.value.find((c) => c.code.toLowerCase() === key)
    return found?.label || code || 'Lainnya'
  }

  const getCategoryDefaultRate = (code: string): number | null => {
    const key = (code || '').trim().toLowerCase()
    const found = categories.value.find((c) => c.code.toLowerCase() === key)
    if (!found || found.default_rate === null || found.default_rate === undefined) {
      return null
    }
    const n = Number(found.default_rate)
    return Number.isFinite(n) ? n : null
  }

  const fetchCategories = async (force = false) => {
    const bid = options.branchId.value
    const key = cacheKey(bid)

    const result = await cachedFetch(
      key,
      async () => {
        const { data, error } = await supabase
          .from('commission_categories')
          .select('id, branch_id, code, label, default_rate, is_system, sort_order')
          .eq('branch_id', bid)
          .order('sort_order', { ascending: true })
          .order('label', { ascending: true })

        if (error) {
          return { items: makeDefaultCategories(bid), ready: false }
        }
        if (data && data.length > 0) {
          return {
            ready: true,
            items: data.map((item: any) => ({
              id: String(item.id),
              branch_id: item.branch_id as BranchId,
              code: String(item.code),
              label: String(item.label),
              default_rate:
                item.default_rate !== null && item.default_rate !== undefined
                  ? Number(item.default_rate)
                  : null,
              is_system: Boolean(item.is_system),
              sort_order: Number(item.sort_order ?? 100),
            })),
          }
        }
        return { items: makeDefaultCategories(bid), ready: true }
      },
      {
        staleMs: CATEGORY_STALE_MS,
        force,
        onBackgroundUpdate: (fresh) => {
          if (options.branchId.value === bid) {
            categories.value = fresh.items
            categoryTableReady.value = fresh.ready
          }
        },
      }
    )

    if (options.branchId.value === bid) {
      categories.value = result.items
      categoryTableReady.value = result.ready
    }
  }

  const saveCategory = async (payload: {
    id: string | null
    label: string
    default_rate: number | null
  }) => {
    const cleanLabel = payload.label.trim()
    if (!cleanLabel) throw new Error('Nama kategori wajib diisi.')

    saving.value = true
    errorMsg.value = ''
    try {
      if (payload.id) {
        const { error } = await supabase
          .from('commission_categories')
          .update({
            label: cleanLabel,
            default_rate: payload.default_rate,
          })
          .eq('id', payload.id)
          .eq('branch_id', options.branchId.value)
        if (error) throw error
      } else {
        const baseCode = slugifyCategory(cleanLabel)
        const existingCodes = new Set(
          categories.value.map((c) => c.code.toLowerCase())
        )
        let nextCode = baseCode
        let suffix = 2
        while (existingCodes.has(nextCode)) {
          nextCode = `${baseCode}-${suffix}`
          suffix += 1
        }
        const maxSort = categories.value.reduce(
          (m, c) => Math.max(m, c.sort_order || 0),
          60
        )
        const { error } = await supabase.from('commission_categories').insert({
          branch_id: options.branchId.value,
          code: nextCode,
          label: cleanLabel,
          default_rate: payload.default_rate,
          is_system: false,
          sort_order: maxSort + 10,
        })
        if (error) throw error
      }
      invalidateCache(cacheKey(options.branchId.value))
      await fetchCategories(true)
    } catch (err: any) {
      const msg = err?.message || 'Gagal menyimpan kategori komisi'
      errorMsg.value = msg.includes('commission_categories')
        ? 'Tabel commission_categories belum dibuat. Jalankan SQL kategori di Supabase terlebih dahulu.'
        : msg
      throw new Error(errorMsg.value)
    } finally {
      saving.value = false
    }
  }

  const deleteCategory = async (cat: CommissionCategoryItem) => {
    if (!cat.id) {
      throw new Error(
        'Jalankan SQL commission_categories di Supabase terlebih dahulu.'
      )
    }
    if (cat.code === 'ongkir') {
      throw new Error(
        'Kategori Ongkir tidak bisa dihapus karena terhubung ke kalkulator jarak (label & rate tetap bisa diedit).'
      )
    }
    saving.value = true
    errorMsg.value = ''
    try {
      const { error } = await supabase
        .from('commission_categories')
        .delete()
        .eq('id', cat.id)
        .eq('branch_id', options.branchId.value)
      if (error) throw error
      invalidateCache(cacheKey(options.branchId.value))
      await fetchCategories(true)
    } catch (err: any) {
      errorMsg.value = err?.message || 'Gagal menghapus kategori komisi'
      throw err
    } finally {
      saving.value = false
    }
  }

  return {
    categories,
    categoryTableReady,
    saving,
    errorMsg,
    getCategoryLabel,
    getCategoryDefaultRate,
    fetchCategories,
    saveCategory,
    deleteCategory,
  }
}