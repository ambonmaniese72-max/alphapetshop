<script setup lang="ts">
import { reactive, watch } from 'vue'
import { X } from 'lucide-vue-next'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import type { PetPayload } from '@/types/client'

const props = defineProps<{
  ownerId: string
  ownerName: string
  branchName: string
  saving: boolean
}>()

const emit = defineEmits<{
  close: []
  save: [payload: PetPayload]
}>()

const form = reactive({
  name: '',
  species: 'Cat',
  breed: '',
  gender: 'Male',
  age: '',
})

watch(
  () => props.ownerId,
  () => {
    form.name = ''
    form.species = 'Cat'
    form.breed = ''
    form.gender = 'Male'
    form.age = ''
  },
  { immediate: true }
)

const submit = () => {
  emit('save', {
    owner_id: props.ownerId,
    name: form.name.trim(),
    species: form.species.trim(),
    breed: form.breed.trim() || null,
    gender: form.gender || null,
    age: form.age.trim() || null,
  })
}
</script>

<template>
  <div
    class="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
    @click.self="emit('close')"
  >
    <Card class="w-full max-w-md bg-background border-border">
      <CardHeader class="flex flex-row items-center justify-between pb-3">
        <div>
          <CardTitle class="text-base">Register New Pet</CardTitle>
          <p class="text-[11px] text-muted-foreground mt-0.5">
            {{ ownerName || 'Owner' }} • {{ branchName }}
          </p>
        </div>
        <button type="button" @click="emit('close')">
          <X class="h-4 w-4" />
        </button>
      </CardHeader>
      <CardContent>
        <form class="space-y-4" @submit.prevent="submit">
          <div class="space-y-1">
            <label class="text-xs font-medium">Pet Name *</label>
            <Input v-model="form.name" required placeholder="Mochi" />
          </div>
          <div class="grid grid-cols-2 gap-3">
            <div class="space-y-1">
              <label class="text-xs font-medium">Species *</label>
              <select
                v-model="form.species"
                class="w-full h-9 rounded-md border border-input bg-background px-3 text-sm"
              >
                <option value="Cat">Cat</option>
                <option value="Dog">Dog</option>
                <option value="Rabbit">Rabbit</option>
                <option value="Bird">Bird</option>
                <option value="Other">Other</option>
              </select>
            </div>
            <div class="space-y-1">
              <label class="text-xs font-medium">Gender</label>
              <select
                v-model="form.gender"
                class="w-full h-9 rounded-md border border-input bg-background px-3 text-sm"
              >
                <option value="Male">Male</option>
                <option value="Female">Female</option>
              </select>
            </div>
          </div>
          <div class="grid grid-cols-2 gap-3">
            <div class="space-y-1">
              <label class="text-xs font-medium">Breed</label>
              <Input v-model="form.breed" placeholder="Persian / Domestic" />
            </div>
            <div class="space-y-1">
              <label class="text-xs font-medium">Age</label>
              <Input v-model="form.age" placeholder="2 years" />
            </div>
          </div>
          <div class="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" @click="emit('close')">
              Cancel
            </Button>
            <Button type="submit" :disabled="saving">
              {{ saving ? 'Saving...' : 'Save Pet' }}
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  </div>
</template>