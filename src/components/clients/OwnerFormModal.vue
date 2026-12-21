<script setup lang="ts">
import { computed, reactive, watch } from 'vue'
import { X } from 'lucide-vue-next'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import type { OwnerPayload, OwnerRow } from '@/types/client'

const props = defineProps<{
  owner: OwnerRow | null
  branchName: string
  groupChipOptions: string[]
  saving: boolean
}>()

const emit = defineEmits<{
  close: []
  save: [payload: OwnerPayload]
}>()

const form = reactive({
  name: '',
  phone_wa: '',
  customer_group: '',
  address: '',
  notes: '',
})

const isEditing = computed(() => Boolean(props.owner?.id))

watch(
  () => props.owner,
  (val) => {
    form.name = val?.name ?? ''
    form.phone_wa = val?.phone_wa ?? ''
    form.customer_group = val?.customer_group ?? ''
    form.address = val?.address ?? ''
    form.notes = val?.notes ?? ''
  },
  { immediate: true }
)

const submit = () => {
  emit('save', {
    name: form.name.trim(),
    phone_wa: form.phone_wa.trim() || null,
    customer_group: form.customer_group.trim() || null,
    address: form.address.trim() || null,
    notes: form.notes.trim() || null,
  })
}
</script>

<template>
  <div
    class="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
    @click.self="emit('close')"
  >
    <Card
      class="w-full max-w-md bg-background border-border max-h-[90vh] overflow-y-auto"
    >
      <CardHeader class="flex flex-row items-center justify-between pb-3">
        <div>
          <CardTitle class="text-base">
            {{ isEditing ? 'Edit Owner' : 'Add New Owner' }}
          </CardTitle>
          <p class="text-[11px] text-muted-foreground mt-0.5">
            Outlet: {{ branchName }}
          </p>
        </div>
        <button type="button" @click="emit('close')">
          <X class="h-4 w-4" />
        </button>
      </CardHeader>
      <CardContent>
        <form class="space-y-4" @submit.prevent="submit">
          <div class="space-y-1">
            <label class="text-xs font-medium">Owner Name *</label>
            <Input v-model="form.name" required placeholder="Budi Santoso" />
          </div>
          <div class="space-y-1">
            <label class="text-xs font-medium">WhatsApp Number</label>
            <Input v-model="form.phone_wa" placeholder="081234567890" />
          </div>
          <div class="space-y-1.5">
            <label class="text-xs font-medium">Grup Pelanggan (opsional)</label>
            <div class="flex flex-wrap gap-1.5">
              <button
                type="button"
                class="px-2 py-0.5 rounded-full text-[11px] border transition-colors"
                :class="
                  form.customer_group.trim() === ''
                    ? 'bg-primary text-primary-foreground border-primary'
                    : 'border-border text-muted-foreground hover:text-foreground'
                "
                @click="form.customer_group = ''"
              >
                Tanpa Grup
              </button>
              <button
                v-for="grp in groupChipOptions"
                :key="grp"
                type="button"
                class="px-2 py-0.5 rounded-full text-[11px] border transition-colors"
                :class="
                  form.customer_group.trim().toLowerCase() === grp.toLowerCase()
                    ? 'bg-primary text-primary-foreground border-primary'
                    : 'border-border text-muted-foreground hover:text-foreground'
                "
                @click="form.customer_group = grp"
              >
                {{ grp }}
              </button>
            </div>
            <Input
              v-model="form.customer_group"
              placeholder="Atau ketik nama grup baru..."
              class="h-8 text-xs"
            />
          </div>
          <div class="space-y-1">
            <label class="text-xs font-medium">Address</label>
            <Input
              v-model="form.address"
              placeholder="Dukuh Kupang, Surabaya"
            />
          </div>
          <div class="space-y-1">
            <label class="text-xs font-medium">Notes</label>
            <Input v-model="form.notes" placeholder="Optional notes..." />
          </div>
          <div class="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" @click="emit('close')">
              Cancel
            </Button>
            <Button type="submit" :disabled="saving">
              {{
                saving
                  ? 'Saving...'
                  : isEditing
                    ? 'Update Owner'
                    : 'Save Owner'
              }}
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  </div>
</template>