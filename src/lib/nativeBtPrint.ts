export interface BtDevice {
  id?: string
  address?: string
  name?: string
}

interface CordovaBtSerial {
  isEnabled: (ok: () => void, fail: () => void) => void
  list: (ok: (devices: BtDevice[]) => void, fail: (err: unknown) => void) => void
  connect: (address: string, ok: () => void, fail: (err: unknown) => void) => void
  disconnect: (ok: () => void, fail: (err: unknown) => void) => void
  write: (data: ArrayBuffer | Uint8Array | string, ok: () => void, fail: (err: unknown) => void) => void
}

const STORAGE_KEY = 'alpha_bt_printer_mac'

function getBt(): CordovaBtSerial | null {
  return (window as { bluetoothSerial?: CordovaBtSerial }).bluetoothSerial ?? null
}

export function isNativeBtAvailable(): boolean {
  return Boolean(getBt())
}

export function listPairedPrinters(): Promise<BtDevice[]> {
  const bt = getBt()
  if (!bt) return Promise.reject(new Error('Bluetooth native belum tersedia di aplikasi ini.'))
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

export async function printEscPosNative(bytes: Uint8Array, address?: string): Promise<void> {
  const bt = getBt()
  if (!bt) throw new Error('Plugin Bluetooth native belum tersedia.')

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

  await new Promise<void>((resolve, reject) => {
    bt.connect(target, () => resolve(), (e) => reject(new Error(`Gagal konek printer (${target}): ${String(e ?? '')}`)))
  })

  try {
    const buf = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength)
    await new Promise<void>((resolve, reject) => {
      bt.write(buf, () => resolve(), (e) => reject(new Error(`Gagal kirim data ke printer: ${String(e ?? '')}`)))
    })
  } finally {
    await new Promise<void>((resolve) => bt.disconnect(() => resolve(), () => resolve()))
  }
}