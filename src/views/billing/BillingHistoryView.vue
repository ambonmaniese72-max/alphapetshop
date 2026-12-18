<script setup lang="ts">
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
</script>

<template>
  <div class="space-y-4">
    <div>
      <h1 class="text-2xl font-semibold tracking-tight">Riwayat Transaksi</h1>
      <p class="text-sm text-muted-foreground">Lihat invoice yang sudah lunas, cetak ulang PDF, atau kirim ulang WhatsApp.</p>
    </div>
    <Card>
      <CardHeader>
        <CardTitle class="text-base">Daftar Invoice</CardTitle>
      </CardHeader>
      <CardContent class="text-sm text-muted-foreground">
        Nanti kita sambungkan ke tabel <code>invoices</code> + <code>ReceiptModal.vue</code>.
      </CardContent>
    </Card>
  </div>
</template>
