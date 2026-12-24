export interface BtDevice {
  id?: string
  address?: string
  name?: string
}

export interface AlphaNativePlugin {
  listPrinters: () => Promise<{ devices?: BtDevice[] }>
  printEscPos: (opts: { address: string; base64: string }) => Promise<void>
  saveFile: (opts: { fileName: string; mimeType: string; base64: string }) => Promise<{ uri?: string; path?: string }>
  shareFile: (opts: { fileName: string; mimeType: string; base64: string; text?: string; title?: string }) => Promise<void>
}

interface CordovaBtSerial {
  isEnabled: (ok: () => void, fail: () => void) => void
  list: (ok: (devices: BtDevice[]) => void, fail: (err: unknown) => void) => void
  connect: (address: string, ok: () => void, fail: (err: unknown) => void) => void
  disconnect: (ok: () => void, fail: (err: unknown) => void) => void
  write: (data: ArrayBuffer | Uint8Array | string, ok: () => void, fail: (err: unknown) => void) => void
}

interface NativeWindow {
  Capacitor?: {
    isNativePlatform?: () => boolean
    Plugins?: {
      AlphaNative?: AlphaNativePlugin
    }
  }
  bluetoothSerial?: CordovaBtSerial
}

const STORAGE_KEY = 'alpha_bt_printer_mac'

function win(): NativeWindow {
  return window as unknown as NativeWindow
}

export function isNativeApp(): boolean {
  return Boolean(win().Capacitor?.isNativePlatform?.())
}

export function getAlphaNative(): AlphaNativePlugin | null {
  return win().Capacitor?.Plugins?.AlphaNative ?? null
}

function getBt(): CordovaBtSerial | null {
  return win().bluetoothSerial ?? null
}

export function isNativeBtAvailable(): boolean {
  return Boolean(getAlphaNative() || getBt())
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = ''
  const chunk = 0x8000
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk))
  }
  return btoa(binary)
}

function base64ToBytes(base64: string): Uint8Array {
  const binary = atob(base64.trim())
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i)
  }
  return bytes
}

export async function listPairedPrinters(): Promise<BtDevice[]> {
  const native = getAlphaNative()
  if (native) {
    const res = await native.listPrinters()
    return Array.isArray(res?.devices) ? res.devices : []
  }

  const bt = getBt()
  if (!bt) throw new Error('Bluetooth native belum tersedia di aplikasi ini.')
  return new Promise((resolve, reject) => {
    bt.isEnabled(
      () => bt.list(resolve, (e) => reject(new Error(String(e ?? 'Gagal baca daftar Bluetooth.')))),
      () => reject(new Error('Bluetooth HP belum aktif. Nyalakan Bluetooth terlebih dahulu.'))
    )
  })
}

export function savePrinterAddress(address: string) {
  localStorage.setItem(STORAGE_KEY, address)
}

export function getSavedPrinterAddress(): string {
  return localStorage.getItem(STORAGE_KEY) || ''
}

export async function printEscPosNative(input: Uint8Array | string, address?: string): Promise<void> {
  const native = getAlphaNative()
  const bt = getBt()
  if (!native && !bt) throw new Error('Plugin Bluetooth native belum tersedia.')

  let target = address || getSavedPrinterAddress()
  if (!target) {
    const devices = await listPairedPrinters()
    const picked =
      devices.find((d) => /print|pos|rpp|pt-|mtp|panda|eppos|thermal|bt/i.test(d.name ?? '')) ??
      devices[0]
    target = picked?.address || picked?.id || ''
    if (!target) throw new Error('Belum ada printer Bluetooth yang di-pair di HP.')
    savePrinterAddress(target)
  }

  if (native) {
    const base64 = typeof input === 'string' ? input.trim() : bytesToBase64(input)
    await native.printEscPos({ address: target, base64 })
    return
  }

  const bytes = typeof input === 'string' ? base64ToBytes(input) : input
  await new Promise<void>((resolve, reject) => {
    bt!.connect(target, () => resolve(), (e) => reject(new Error(`Gagal konek printer (${target}): ${String(e ?? '')}`)))
  })

  try {
    const buf = new ArrayBuffer(bytes.byteLength)
    new Uint8Array(buf).set(bytes)
    await new Promise<void>((resolve, reject) => {
      bt!.write(buf, () => resolve(), (e) => reject(new Error(`Gagal kirim data ke printer: ${String(e ?? '')}`)))
    })
  } finally {
    await new Promise<void>((resolve) => bt!.disconnect(() => resolve(), () => resolve()))
  }
}