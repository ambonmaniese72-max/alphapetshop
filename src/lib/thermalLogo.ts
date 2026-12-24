export interface BranchLogoAsset {
  escpos: number[]
  previewUrl: string
}

const PAPER_WIDTH_PX = 240 // 30 bytes/baris, aman untuk buffer printer 58mm

const BAYER4: number[][] = [
  [0, 8, 2, 10],
  [12, 4, 14, 6],
  [3, 11, 1, 9],
  [15, 7, 13, 5],
]
const cache = new Map<string, BranchLogoAsset | null>()
const pending = new Map<string, Promise<BranchLogoAsset | null>>()

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    if (/^https?:\/\//.test(src) && !src.startsWith(location.origin)) {
      img.crossOrigin = 'anonymous'
    }
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error(`Logo failed: ${src}`))
    img.src = src
  })
}

function stripBlackCorners(canvas: HTMLCanvasElement, ctx: CanvasRenderingContext2D): void {
  const pw = canvas.width
  const ph = canvas.height
  const imgData = ctx.getImageData(0, 0, pw, ph)
  const px = imgData.data
  const total = pw * ph
  const seen = new Uint8Array(total)
  const queue = new Int32Array(total)
  let head = 0
  let tail = 0
  const isBg = (p: number) => {
    const i = p * 4
    return (
      (px[i + 3] ?? 0) < 20 ||
      ((px[i] ?? 255) < 28 && (px[i + 1] ?? 255) < 28 && (px[i + 2] ?? 255) < 28)
    )
  }
  const push = (p: number) => {
    if (seen[p] || !isBg(p)) return
    seen[p] = 1
    queue[tail++] = p
  }
  for (let x = 0; x < pw; x++) {
    push(x)
    push((ph - 1) * pw + x)
  }
  for (let y = 0; y < ph; y++) {
    push(y * pw)
    push(y * pw + (pw - 1))
  }
  while (head < tail) {
    const p = queue[head++] ?? 0
    px[p * 4 + 3] = 0
    const x = p % pw
    const y = (p - x) / pw
    if (x > 0) push(p - 1)
    if (x + 1 < pw) push(p + 1)
    if (y > 0) push(p - pw)
    if (y + 1 < ph) push(p + pw)
  }
  ctx.putImageData(imgData, 0, 0)
}

export function getCachedBranchLogo(logoUrl?: string): BranchLogoAsset | null {
  return logoUrl ? (cache.get(logoUrl) ?? null) : null
}

export function getCachedLogoEscPos(logoUrl?: string): number[] | null {
  return logoUrl ? (cache.get(logoUrl)?.escpos ?? null) : null
}

export async function loadBranchLogo(
  logoUrl?: string,
  opts?: { maxSize?: number; stripBlackBg?: boolean }
): Promise<BranchLogoAsset | null> {
  if (!logoUrl || typeof document === 'undefined') return null
  if (cache.has(logoUrl)) return cache.get(logoUrl) ?? null
  const active = pending.get(logoUrl)
  if (active) return active

  const maxSize = Math.min(PAPER_WIDTH_PX, opts?.maxSize ?? 160)
  const stripBlackBg = Boolean(opts?.stripBlackBg)

  const task = (async (): Promise<BranchLogoAsset | null> => {
    try {
      const img = await loadImage(logoUrl)
      const srcW = img.naturalWidth || img.width
      const srcH = img.naturalHeight || img.height
      if (!srcW || !srcH) return null

      let previewUrl = logoUrl
      let drawSource: CanvasImageSource = img
      if (stripBlackBg) {
        const pScale = Math.min(1, 320 / Math.max(srcW, srcH))
        const work = document.createElement('canvas')
        work.width = Math.max(1, Math.round(srcW * pScale))
        work.height = Math.max(1, Math.round(srcH * pScale))
        const wCtx = work.getContext('2d')
        if (!wCtx) return null
        wCtx.drawImage(img, 0, 0, work.width, work.height)
        stripBlackCorners(work, wCtx)
        previewUrl = work.toDataURL('image/png')
        drawSource = work
      }

      const scale = Math.min(maxSize / srcW, maxSize / srcH)
      const drawW = Math.max(8, Math.round(srcW * scale))
      const drawH = Math.max(1, Math.round(srcH * scale))
      const offsetX = Math.floor((PAPER_WIDTH_PX - drawW) / 2)

      const canvas = document.createElement('canvas')
      canvas.width = PAPER_WIDTH_PX
      canvas.height = drawH
      const ctx = canvas.getContext('2d')
      if (!ctx) return null
      ctx.fillStyle = '#ffffff'
      ctx.fillRect(0, 0, PAPER_WIDTH_PX, drawH)
      ctx.drawImage(drawSource, offsetX, 0, drawW, drawH)

      const { data } = ctx.getImageData(0, 0, PAPER_WIDTH_PX, drawH)
      const widthBytes = PAPER_WIDTH_PX / 8 // 30 bytes
      const escpos: number[] = [
        0x1d, 0x76, 0x30, 0x00,
        widthBytes & 0xff, (widthBytes >> 8) & 0xff,
        drawH & 0xff, (drawH >> 8) & 0xff,
      ]
      for (let y = 0; y < drawH; y++) {
        const bRow = BAYER4[y & 3]
        for (let bx = 0; bx < widthBytes; bx++) {
          let byte = 0
          for (let bit = 0; bit < 8; bit++) {
            const x = bx * 8 + bit
            const idx = (y * PAPER_WIDTH_PX + x) * 4
            if ((data[idx + 3] ?? 0) < 128) continue
            const gray =
              0.299 * (data[idx] ?? 255) +
              0.587 * (data[idx + 1] ?? 255) +
              0.114 * (data[idx + 2] ?? 255)
            const threshold = ((bRow?.[x & 3] ?? 0) + 0.5) * 16
            if (gray < threshold) byte |= 1 << (7 - bit)
          }
          escpos.push(byte)
        }
      }
      const asset: BranchLogoAsset = { escpos, previewUrl }
      cache.set(logoUrl, asset)
      return asset
    } catch {
      cache.set(logoUrl, null)
      return null
    } finally {
      pending.delete(logoUrl)
    }
  })()
  pending.set(logoUrl, task)
  return task
}