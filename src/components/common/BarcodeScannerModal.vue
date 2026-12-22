<script setup lang="ts">
import { ref, watch, onBeforeUnmount } from 'vue'
import { BrowserMultiFormatReader, type IScannerControls } from '@zxing/browser'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  X,
  Camera,
  CameraOff,
  Flashlight,
  FlashlightOff,
  ImagePlus,
  Keyboard,
  ScanBarcode,
} from 'lucide-vue-next'

const props = withDefaults(
  defineProps<{
    open: boolean
    title?: string
    hint?: string
    continuous?: boolean
    fullscreen?: boolean
    pauseOnScan?: boolean
    statusMessage?: string | null
    statusType?: 'success' | 'warning' | 'error' | null
  }>(),
  {
    title: 'Scan Barcode',
    hint: 'Arahkan barcode kemasan ke dalam bingkai atau ketik / pakai scanner Bluetooth.',
    continuous: true,
    fullscreen: false,
    pauseOnScan: false,
    statusMessage: null,
    statusType: null,
  }
)

const emit = defineEmits<{
  (e: 'close'): void
  (e: 'detected', code: string): void
  (e: 'resume'): void
}>()

const videoRef = ref<HTMLVideoElement | null>(null)
const fileInputRef = ref<HTMLInputElement | null>(null)
const manualCode = ref('')
const cameraError = ref<string | null>(null)
const starting = ref(false)
const cameraActive = ref(false)
const isPaused = ref(false)
const engineLabel = ref<'native' | 'zxing' | null>(null)
const torchSupported = ref(false)
const torchOn = ref(false)
const decodingPhoto = ref(false)

let mediaStream: MediaStream | null = null
let videoTrack: MediaStreamTrack | null = null
let zxingReader: BrowserMultiFormatReader | null = null
let zxingControls: IScannerControls | null = null
let rafId: number | null = null
let activeStartToken = 0
let singleScanLocked = false
let lastCode = ''
let lastCodeTime = 0
let lastAnyTime = 0

const playBeep = () => {
  try {
    const AudioCtx = window.AudioContext || (window as any).webkitAudioContext
    if (!AudioCtx) return
    const ctx = new AudioCtx()
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.type = 'sine'
    osc.frequency.value = 1800
    gain.gain.value = 0.08
    osc.connect(gain)
    gain.connect(ctx.destination)
    osc.start()
    setTimeout(() => {
      osc.stop()
      ctx.close().catch(() => {})
    }, 80)
  } catch {
    // Abaikan jika browser membatasi autoplay audio
  }
}

const triggerFeedback = () => {
  playBeep()
  try {
    navigator.vibrate?.(60)
  } catch {
    // Abaikan jika perangkat tidak mendukung getar
  }
}

const stopCamera = () => {
  activeStartToken += 1
  if (rafId !== null) {
    cancelAnimationFrame(rafId)
    rafId = null
  }
  if (zxingControls) {
    try {
      zxingControls.stop()
    } catch {
      // ignore
    }
    zxingControls = null
  }
  if (mediaStream) {
    for (const track of mediaStream.getTracks()) {
      try {
        track.stop()
      } catch {
        // ignore
      }
    }
    mediaStream = null
  }
  videoTrack = null
  torchSupported.value = false
  torchOn.value = false
  cameraActive.value = false
  engineLabel.value = null
  if (videoRef.value) {
    videoRef.value.srcObject = null
  }
}

const pauseScanning = () => {
  isPaused.value = true
  try {
    videoRef.value?.pause()
  } catch {
    // ignore
  }
}

const resumeScan = () => {
  isPaused.value = false
  lastCode = ''
  lastCodeTime = 0
  // Jeda singkat agar frame lama tidak langsung terbaca ulang
  lastAnyTime = Date.now() - 200
  emit('resume')

  if (mediaStream && videoTrack && videoTrack.readyState === 'live' && videoRef.value) {
    videoRef.value.play().catch(() => {
      startCamera()
    })
  } else {
    startCamera()
  }
}

const finishSingleScanIfNeeded = () => {
  if (!props.continuous && !props.pauseOnScan) {
    singleScanLocked = true
    stopCamera()
  }
}

const handleRawDecoded = (raw: string) => {
  if (singleScanLocked || isPaused.value) return
  const code = raw.trim()
  if (!code) return
  const now = Date.now()
  if (code === lastCode && now - lastCodeTime < 1500) return
  if (now - lastAnyTime < 600) return

  lastCode = code
  lastCodeTime = now
  lastAnyTime = now

  if (props.pauseOnScan) {
    pauseScanning()
    triggerFeedback()
    emit('detected', code)
    return
  }

  finishSingleScanIfNeeded()
  triggerFeedback()
  emit('detected', code)

  if (!props.continuous) {
    emit('close')
  }
}

const startNativeDetectorLoop = (token: number, detector: any) => {
  let busy = false
  const tick = async () => {
    if (token !== activeStartToken || singleScanLocked || !videoRef.value) return
    if (!isPaused.value && !busy && videoRef.value.readyState >= 2) {
      busy = true
      try {
        const results = await detector.detect(videoRef.value)
        if (
          token === activeStartToken &&
          !singleScanLocked &&
          !isPaused.value &&
          Array.isArray(results) &&
          results.length > 0
        ) {
          const val = results[0]?.rawValue
          if (val) handleRawDecoded(String(val))
        }
      } catch {
        // lanjut frame berikutnya
      } finally {
        busy = false
      }
    }
    if (token === activeStartToken && !singleScanLocked) {
      rafId = requestAnimationFrame(tick)
    }
  }
  rafId = requestAnimationFrame(tick)
}

const startCamera = async () => {
  stopCamera()
  if (singleScanLocked || isPaused.value) return
  const token = activeStartToken
  cameraError.value = null

  if (!window.isSecureContext && location.hostname !== 'localhost' && location.hostname !== '127.0.0.1') {
    cameraError.value =
      'Kamera HP diblokir karena halaman dibuka lewat HTTP. Buka lewat URL HTTPS deploy atau pakai input manual / foto / scanner Bluetooth di bawah.'
    return
  }

  if (!navigator.mediaDevices?.getUserMedia) {
    cameraError.value = 'Browser ini tidak mendukung akses kamera langsung. Gunakan tombol Ambil Foto atau input manual.'
    return
  }

  starting.value = true
  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      video: {
        facingMode: { ideal: 'environment' },
        width: { ideal: 1280 },
        height: { ideal: 720 },
      },
      audio: false,
    })

    if (token !== activeStartToken || singleScanLocked) {
      stream.getTracks().forEach((t) => t.stop())
      return
    }

    mediaStream = stream
    videoTrack = stream.getVideoTracks()[0] ?? null

    const caps = (videoTrack as any)?.getCapabilities?.()
    torchSupported.value = Boolean(caps && caps.torch)

    const videoEl = videoRef.value
    if (!videoEl) {
      stopCamera()
      return
    }
    videoEl.srcObject = stream
    if (!isPaused.value) {
      await videoEl.play().catch(() => {})
    }

    if (token !== activeStartToken || singleScanLocked) return

    const BD = (window as any).BarcodeDetector
    let nativeDetector: any = null
    if (BD) {
      try {
        nativeDetector = new BD({
          formats: ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128', 'code_39', 'code_93', 'itf', 'qr_code'],
        })
      } catch {
        try {
          nativeDetector = new BD()
        } catch {
          nativeDetector = null
        }
      }
    }

    if (nativeDetector) {
      engineLabel.value = 'native'
      cameraActive.value = true
      startNativeDetectorLoop(token, nativeDetector)
    } else {
      if (!zxingReader) zxingReader = new BrowserMultiFormatReader()
      engineLabel.value = 'zxing'
      cameraActive.value = true
      const controls = await zxingReader.decodeFromStream(stream, videoEl, (result) => {
        if (token !== activeStartToken || singleScanLocked || isPaused.value) return
        if (result) {
          handleRawDecoded(result.getText())
        }
      })
      if (token !== activeStartToken || singleScanLocked) {
        controls.stop()
        return
      }
      zxingControls = controls
    }
  } catch (err: any) {
    if (token !== activeStartToken) return
    stopCamera()
    const name = String(err?.name || '')
    if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
      cameraError.value = 'Izin kamera ditolak. Aktifkan izin kamera untuk situs ini di pengaturan browser HP.'
    } else if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
      cameraError.value = 'Kamera tidak ditemukan pada perangkat ini. Gunakan input manual / scanner Bluetooth.'
    } else {
      cameraError.value = err?.message || 'Gagal menyalakan kamera.'
    }
  } finally {
    if (token === activeStartToken) {
      starting.value = false
    }
  }
}

const toggleTorch = async () => {
  if (!videoTrack || !torchSupported.value) return
  const next = !torchOn.value
  try {
    await (videoTrack as any).applyConstraints({ advanced: [{ torch: next }] })
    torchOn.value = next
  } catch {
    cameraError.value = 'Lampu senter tidak dapat diaktifkan pada perangkat ini.'
  }
}

const submitManual = () => {
  const code = manualCode.value.trim()
  if (!code) return
  lastCode = ''
  lastAnyTime = 0
  manualCode.value = ''

  if (props.pauseOnScan) {
    pauseScanning()
    triggerFeedback()
    emit('detected', code)
    return
  }

  finishSingleScanIfNeeded()
  triggerFeedback()
  emit('detected', code)
  if (!props.continuous) {
    emit('close')
  }
}

const triggerPhotoInput = () => {
  fileInputRef.value?.click()
}

const handleFileChange = async (ev: Event) => {
  const input = ev.target as HTMLInputElement
  const file = input.files?.[0]
  if (!file) return
  decodingPhoto.value = true
  cameraError.value = null
  const url = URL.createObjectURL(file)
  try {
    if (!zxingReader) zxingReader = new BrowserMultiFormatReader()
    const res = await zxingReader.decodeFromImageUrl(url)
    lastCode = ''
    lastAnyTime = 0
    const code = res.getText().trim()

    if (props.pauseOnScan) {
      pauseScanning()
      triggerFeedback()
      emit('detected', code)
      return
    }

    finishSingleScanIfNeeded()
    triggerFeedback()
    emit('detected', code)
    if (!props.continuous) {
      emit('close')
    }
  } catch {
    cameraError.value = 'Barcode pada foto tidak terbaca. Coba foto lebih dekat, fokus, dan cukup cahaya.'
  } finally {
    URL.revokeObjectURL(url)
    decodingPhoto.value = false
    input.value = ''
  }
}

watch(
  () => props.open,
  (isOpen) => {
    if (isOpen) {
      manualCode.value = ''
      singleScanLocked = false
      isPaused.value = false
      lastCode = ''
      lastCodeTime = 0
      lastAnyTime = 0
      setTimeout(() => {
        if (props.open && !singleScanLocked && !isPaused.value) startCamera()
      }, 60)
    } else {
      singleScanLocked = true
      isPaused.value = false
      stopCamera()
    }
  },
  { immediate: true }
)

onBeforeUnmount(stopCamera)
</script>

<template>
  <div
    v-if="open"
    :class="
      fullscreen
        ? 'fixed inset-0 z-[70] bg-black flex flex-col'
        : 'fixed inset-0 z-[70] bg-black/70 flex items-center justify-center p-3 sm:p-4'
    "
    @click.self="!fullscreen && emit('close')"
  >
    <div
      :class="
        fullscreen
          ? 'w-full h-[100dvh] flex flex-col bg-black text-white overflow-hidden'
          : 'w-full max-w-md bg-background text-foreground border border-border rounded-xl shadow-sm overflow-hidden max-h-[94vh] flex flex-col'
      "
    >
      <!-- Header -->
      <div
        :class="
          fullscreen
            ? 'flex items-center justify-between gap-3 px-4 py-3 bg-zinc-950/90 border-b border-white/10 shrink-0'
            : 'flex flex-row items-center justify-between px-4 py-3 border-b border-border shrink-0'
        "
      >
        <div class="min-w-0">
          <h3 class="text-base font-semibold flex items-center gap-2 leading-tight">
            <ScanBarcode class="h-4 w-4 shrink-0" :class="fullscreen ? 'text-emerald-400' : 'text-primary'" />
            <span class="truncate">{{ title }}</span>
          </h3>
          <p class="text-[11px] mt-0.5 truncate" :class="fullscreen ? 'text-zinc-300' : 'text-muted-foreground'">
            {{ isPaused ? 'Kamera dijeda — pilih Scan Lagi atau Bayar.' : hint }}
          </p>
        </div>
        <button
          type="button"
          @click="emit('close')"
          :class="
            fullscreen
              ? 'h-9 w-9 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center text-white shrink-0'
              : 'p-1 text-muted-foreground hover:text-foreground shrink-0'
          "
          aria-label="Tutup scanner"
        >
          <X class="h-4 w-4" />
        </button>
      </div>

      <!-- Content -->
      <div :class="fullscreen ? 'flex-1 min-h-0 flex flex-col' : 'p-3 sm:p-4 space-y-3 overflow-y-auto'">
        <!-- Live Camera Viewfinder -->
        <div
          :class="
            fullscreen
              ? 'relative flex-1 min-h-0 w-full bg-black overflow-hidden flex items-center justify-center'
              : 'relative rounded-lg overflow-hidden bg-black aspect-[4/3] w-full flex items-center justify-center'
          "
        >
          <video ref="videoRef" playsinline muted autoplay class="w-full h-full object-cover" />

          <!-- Overlay reticle (aktif saat scanning) -->
          <div
            v-if="cameraActive && !isPaused"
            class="pointer-events-none absolute inset-0 flex items-center justify-center"
          >
            <div
              :class="
                fullscreen
                  ? 'w-[82%] max-w-sm h-[30%] rounded-xl border-2 border-emerald-400/95 shadow-[0_0_0_9999px_rgba(0,0,0,0.45)]'
                  : 'w-[78%] h-[42%] rounded-lg border-2 border-emerald-400/90 shadow-[0_0_0_9999px_rgba(0,0,0,0.38)]'
              "
            />
          </div>

          <!-- Overlay indikator saat kamera freeze (pauseOnScan) -->
          <div
            v-if="pauseOnScan && isPaused"
            class="pointer-events-none absolute inset-0 bg-black/45 flex items-center justify-center p-4"
          >
            <div
              class="rounded-full px-4 py-1.5 text-xs font-semibold tracking-wide shadow-lg border"
              :class="
                statusType === 'error'
                  ? 'bg-destructive/90 border-destructive/60 text-white'
                  : 'bg-emerald-600/90 border-emerald-400/70 text-white'
              "
            >
              {{ statusType === 'error' ? 'Barcode Belum Terdaftar' : 'Berhasil Terbaca • Kamera Dijeda' }}
            </div>
          </div>

          <div
            v-if="cameraActive && engineLabel"
            class="absolute top-3 left-3 rounded bg-black/60 px-2 py-0.5 text-[10px] font-medium text-white"
          >
            {{ engineLabel === 'native' ? 'Mode Cepat (Native)' : 'Mode Kompatibel (ZXing)' }}
          </div>

          <div
            v-if="starting && !isPaused"
            class="absolute inset-0 bg-black/75 flex flex-col items-center justify-center gap-2 text-white text-xs"
          >
            <Camera class="h-6 w-6 animate-pulse" />
            <span>Menyalakan kamera...</span>
          </div>

          <div
            v-if="!cameraActive && !starting && !isPaused"
            class="absolute inset-0 bg-zinc-900 flex flex-col items-center justify-center gap-2 p-4 text-center text-zinc-200 text-xs"
          >
            <CameraOff class="h-7 w-7 opacity-70" />
            <span>{{ cameraError || 'Kamera belum aktif.' }}</span>
            <Button type="button" size="sm" variant="secondary" class="mt-1 gap-1.5" @click="startCamera">
              <Camera class="h-3.5 w-3.5" />
              <span>Coba Aktifkan Kamera</span>
            </Button>
          </div>
        </div>

        <!-- Bottom Dock / Controls -->
        <div
          :class="
            fullscreen
              ? 'shrink-0 bg-zinc-950/95 border-t border-white/10 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] space-y-2.5'
              : 'space-y-3'
          "
        >
          <!-- Panel khusus saat paused (Pause-on-Scan) -->
          <template v-if="pauseOnScan && isPaused && $slots.paused">
            <slot name="paused" :resume="resumeScan" />
          </template>

          <template v-else>
            <!-- Status banner hasil scan terakhir -->
            <div
              v-if="statusMessage"
              class="rounded-md border px-3 py-2 text-xs font-medium"
              :class="
                statusType === 'error'
                  ? 'border-destructive/40 bg-destructive/10 text-destructive'
                  : statusType === 'warning'
                    ? 'border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300'
                    : 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
              "
            >
              {{ statusMessage }}
            </div>

            <!-- Bar ringkas saat live scan (mis. tombol Bayar) -->
            <slot name="live-footer" />

            <!-- Camera controls -->
            <div class="flex flex-wrap items-center gap-2">
              <Button
                v-if="torchSupported && cameraActive"
                type="button"
                variant="outline"
                size="sm"
                class="gap-1.5 flex-1"
                :class="fullscreen ? 'bg-zinc-900 border-white/20 text-white hover:bg-zinc-800 hover:text-white' : ''"
                @click="toggleTorch"
              >
                <FlashlightOff v-if="torchOn" class="h-3.5 w-3.5" />
                <Flashlight v-else class="h-3.5 w-3.5" />
                <span>{{ torchOn ? 'Matikan Senter' : 'Senter' }}</span>
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                class="gap-1.5 flex-1"
                :class="fullscreen ? 'bg-zinc-900 border-white/20 text-white hover:bg-zinc-800 hover:text-white' : ''"
                :disabled="decodingPhoto"
                @click="triggerPhotoInput"
              >
                <ImagePlus class="h-3.5 w-3.5" />
                <span>{{ decodingPhoto ? 'Membaca Foto...' : 'Scan dari Foto' }}</span>
              </Button>
              <input
                ref="fileInputRef"
                type="file"
                accept="image/*"
                capture="environment"
                class="hidden"
                @change="handleFileChange"
              />
            </div>

            <!-- Input Manual / Bluetooth HID Scanner -->
            <form
              @submit.prevent="submitManual"
              class="space-y-1.5 pt-2 border-t"
              :class="fullscreen ? 'border-white/10' : 'border-border'"
            >
              <label
                class="text-[11px] font-medium flex items-center gap-1.5"
                :class="fullscreen ? 'text-zinc-300' : 'text-muted-foreground'"
              >
                <Keyboard class="h-3.5 w-3.5" />
                <span>Input Manual / Scanner Bluetooth-USB (Enter)</span>
              </label>
              <div class="flex gap-2">
                <Input
                  v-model="manualCode"
                  placeholder="Contoh: 8992761132018"
                  class="h-9 text-sm font-mono flex-1"
                  :class="fullscreen ? 'bg-zinc-900 border-white/20 text-white placeholder:text-zinc-400' : ''"
                />
                <Button type="submit" size="sm" class="h-9 px-3">Pakai</Button>
              </div>
            </form>

            <div v-if="!fullscreen" class="flex justify-end pt-1">
              <Button type="button" variant="outline" size="sm" @click="emit('close')">
                {{ continuous ? 'Selesai Scan' : 'Tutup' }}
              </Button>
            </div>
          </template>
        </div>
      </div>
    </div>
  </div>
</template>
