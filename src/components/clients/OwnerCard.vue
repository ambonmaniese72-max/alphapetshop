<script setup lang="ts">
import { PawPrint, Pencil, Plus, Trash2 } from 'lucide-vue-next'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import type { OwnerRow, PetRow } from '@/types/client'

defineProps<{
  owner: OwnerRow
  pets: PetRow[]
}>()

const emit = defineEmits<{
  edit: [owner: OwnerRow]
  addPet: [ownerId: string]
  deletePet: [petId: string]
}>()
</script>

<template>
  <Card>
    <CardHeader class="pb-3 flex flex-row items-start justify-between gap-2">
      <div class="min-w-0 space-y-1">
        <div class="flex flex-wrap items-center gap-1.5">
          <CardTitle class="text-base">{{ owner.name }}</CardTitle>
          <Badge
            v-if="owner.customer_group"
            variant="secondary"
            class="text-[10px] px-1.5 py-0"
          >
            {{ owner.customer_group }}
          </Badge>
        </div>
        <p class="text-xs text-muted-foreground">
          {{ owner.phone_wa || 'No WhatsApp' }}
          <span v-if="owner.address"> • {{ owner.address }}</span>
        </p>
        <p v-if="owner.notes" class="text-[11px] text-muted-foreground italic">
          {{ owner.notes }}
        </p>
      </div>
      <div class="flex items-center gap-1.5 shrink-0">
        <Button
          variant="ghost"
          size="icon"
          class="h-8 w-8"
          title="Edit Owner"
          @click="emit('edit', owner)"
        >
          <Pencil class="h-3.5 w-3.5" />
        </Button>
        <Button
          variant="outline"
          size="sm"
          class="gap-1 h-8 text-xs"
          @click="emit('addPet', owner.id)"
        >
          <Plus class="h-3.5 w-3.5" />
          <span>Add Pet</span>
        </Button>
      </div>
    </CardHeader>
    <CardContent class="pt-0 space-y-2">
      <div
        v-if="pets.length === 0"
        class="text-xs text-muted-foreground italic"
      >
        No pets registered yet.
      </div>
      <div
        v-for="pet in pets"
        :key="pet.id"
        class="flex items-center justify-between rounded-md border border-border px-3 py-2 text-sm"
      >
        <div class="flex items-center gap-2.5">
          <PawPrint class="h-4 w-4 text-muted-foreground" />
          <div>
            <p class="font-medium leading-none">{{ pet.name }}</p>
            <p class="text-xs text-muted-foreground mt-1">
              {{ pet.species }}<span v-if="pet.breed"> • {{ pet.breed }}</span><span v-if="pet.gender"> • {{ pet.gender }}</span><span v-if="pet.age"> • {{ pet.age }}</span>
            </p>
          </div>
        </div>
        <button
          type="button"
          class="text-muted-foreground hover:text-foreground"
          title="Delete Pet"
          @click="emit('deletePet', pet.id)"
        >
          <Trash2 class="h-3.5 w-3.5" />
        </button>
      </div>
    </CardContent>
  </Card>
</template>