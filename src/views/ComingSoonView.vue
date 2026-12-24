<script setup lang="ts">
import { computed } from 'vue'
import { useRoute } from 'vue-router'
import { Construction, ArrowLeft } from 'lucide-vue-next'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'

const route = useRoute()

const title = computed(() => route.meta.featureTitle || 'Modul Baru')
const desc = computed(
  () =>
    route.meta.featureDesc ||
    'Modul ini sedang disiapkan dan akan dikerjakan setelah modul POS dan RME Vet selesai.'
)
</script>

<template>
  <div class="max-w-lg mx-auto py-10">
    <Card>
      <CardContent class="p-8 text-center space-y-4">
        <div class="mx-auto h-12 w-12 rounded-full bg-muted flex items-center justify-center">
          <Construction class="h-6 w-6 text-muted-foreground" />
        </div>
        <div class="space-y-1.5">
          <h1 class="text-xl font-semibold tracking-tight">{{ title }}</h1>
          <p class="text-sm text-muted-foreground">{{ desc }}</p>
        </div>
        <div class="pt-2">
          <RouterLink to="/billing/pos">
            <Button size="sm" class="gap-1.5">
              <ArrowLeft class="h-4 w-4" />
              <span>Kembali ke POS / Kasir</span>
            </Button>
          </RouterLink>
        </div>
      </CardContent>
    </Card>
  </div>
</template>