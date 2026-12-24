const DEFAULT_WS_URL = 'ws://127.0.0.1:40213/'
const WS_URL_KEY = 'rawbt_ws_url'
const WS_MODE_KEY = 'rawbt_ws_mode'

export type RawBtWsMode = 'binary' | 'base64' | 'dataurl'

export function getRawBtWsUrl(): string {
  if (typeof localStorage === 'undefined') return DEFAULT_WS_URL
  return localStorage.getItem(WS_URL_KEY)?.trim() || DEFAULT_WS_URL
}

export function getRawBtWsMode(): RawBtWsMode {
  if (typeof localStorage === 'undefined') return 'binary'
  const mode = localStorage.getItem(WS_MODE_KEY)?.trim()
  if (mode === 'base64' || mode === 'dataurl') return mode
  return 'binary'
}

export function extractBase64FromRawBtUrl(url: string): string | null {
  if (!url) return null
  const withoutHash = (url.split('#')[0] ?? '').replace(/\s+/g, '')
  const match = withoutHash.match(/^(?:intent|rawbt):(?:\/\/)?(?:data:[^;]+;)?(?:base64,)?([A-Za-z0-9+/=%_-]+)$/i)
  const raw = match?.[1]
  if (!raw) return null
  try {
    const decoded = raw.includes('%') ? decodeURIComponent(raw) : raw
    const normalized = decoded.replace(/-/g, '+').replace(/_/g, '/').replace(/\s+/g, '')
    const padLen = (4 - (normalized.length % 4)) % 4
    const padded = normalized + '='.repeat(padLen)
    atob(padded)
    return padded
  } catch {
    return null
  }
}

function base64ToBytes(base64: string): ArrayBuffer {
  const bin = atob(base64)
  const buf = new ArrayBuffer(bin.length)
  const bytes = new Uint8Array(buf)
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i)
  }
  return buf
}

export async function sendRawBtUrlViaWs(
  rawBtIntentUrl: string,
  opts?: { url?: string; mode?: RawBtWsMode; timeoutMs?: number }
): Promise<void> {
  const base64 = extractBase64FromRawBtUrl(rawBtIntentUrl)
  if (!base64) {
    throw new Error('Data ESC/POS tidak valid untuk dikirim ke server RawBT.')
  }
  if (typeof WebSocket === 'undefined') {
    throw new Error('Browser tidak mendukung WebSocket.')
  }

  const wsUrl = opts?.url || getRawBtWsUrl()
  const mode = opts?.mode || getRawBtWsMode()
  const timeoutMs = opts?.timeoutMs ?? 2500

  await new Promise<void>((resolve, reject) => {
    let settled = false
    let sent = false
    let ws: WebSocket | null = null

    const finish = (err?: Error) => {
      if (settled) return
      settled = true
      window.clearTimeout(timer)
      if (ws && ws.readyState === WebSocket.OPEN) {
        try {
          ws.close()
        } catch {
          // ignore close error
        }
      }
      if (err) reject(err)
      else resolve()
    }

    const timer = window.setTimeout(() => {
      try {
        ws?.close()
      } catch {
        // ignore close error
      }
      finish(new Error(`Server RawBT (${wsUrl}) tidak merespons. Pastikan server aktif di RawBT.`))
    }, timeoutMs)

    try {
      ws = new WebSocket(wsUrl)
    } catch {
      finish(new Error(`Alamat WebSocket RawBT tidak valid: ${wsUrl}`))
      return
    }

    ws.onopen = () => {
      if (!ws || settled) return
      try {
        if (mode === 'base64') {
          ws.send(base64)
        } else if (mode === 'dataurl') {
          ws.send(`rawbt:base64,${base64}`)
        } else {
          ws.send(base64ToBytes(base64))
        }
        sent = true
        const waitFlush = () => {
          if (settled) return
          if (ws && ws.readyState === WebSocket.OPEN && ws.bufferedAmount > 0) {
            window.setTimeout(waitFlush, 50)
            return
          }
          finish()
        }
        window.setTimeout(waitFlush, 250)
      } catch (err) {
        finish(err instanceof Error ? err : new Error('Gagal mengirim data ke WebSocket RawBT.'))
      }
    }

    ws.onerror = () => {
      finish(new Error(`Gagal konek ke ${wsUrl}. Aktifkan server lokal/WebSocket di RawBT.`))
    }

    ws.onclose = (ev) => {
      if (settled) return
      if (sent && (ev.code === 1000 || ev.code === 1005)) {
        finish()
      } else {
        finish(new Error(`Koneksi RawBT tertutup (kode ${ev.code}).`))
      }
    }
  })
}