export function normalizeBarcode(raw: string | null | undefined): string {
  return (raw ?? '').trim().toLowerCase()
}

export function isBarcodeMatch(
  storedRaw: string | null | undefined,
  scannedRaw: string
): boolean {
  const stored = normalizeBarcode(storedRaw)
  const scanned = normalizeBarcode(scannedRaw)
  if (!stored || !scanned) return false
  if (stored === scanned) return true
  if (!/^\d{12,13}$/.test(stored) || !/^\d{12,13}$/.test(scanned)) return false
  const normStored = stored.length === 13 && stored.startsWith('0') ? stored.slice(1) : stored
  const normScanned = scanned.length === 13 && scanned.startsWith('0') ? scanned.slice(1) : scanned
  return normStored === normScanned
}

export function barcodeMatchesQuery(
  storedRaw: string | null | undefined,
  queryRaw: string
): boolean {
  const stored = normalizeBarcode(storedRaw)
  const query = normalizeBarcode(queryRaw)
  if (!stored || !query) return false
  if (stored.includes(query)) return true
  return isBarcodeMatch(stored, query)
}
