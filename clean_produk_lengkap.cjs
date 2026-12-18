const fs = require('fs');
const path = require('path');
const XLSX = require('xlsx');

const prodPath = 'C:\\Users\\fikri bhirawidha\\Downloads\\laporan_produk_2026-12-17_21-02-16_54ebdd96.xlsx';
const stockPath = 'C:\\Users\\fikri bhirawidha\\Downloads\\daftar-stok_2026-12-17_19-52-53_6390f486.xlsx';
const outDir = path.join(__dirname, 'data_clean');
if (!fs.existsSync(outDir)) fs.mkdirSync(outDir, { recursive: true });

const readFullSheet = (filePath) => {
  const wb = XLSX.readFile(filePath, { sheetStubs: true });
  const sheet = wb.Sheets[wb.SheetNames[0]];
  const keys = Object.keys(sheet).filter(k => !k.startsWith('!'));
  let maxRow = 0, maxCol = 0;
  for (const k of keys) {
    const c = XLSX.utils.decode_cell(k);
    if (c.r > maxRow) maxRow = c.r;
    if (c.c > maxCol) maxCol = c.c;
  }
  sheet['!ref'] = XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: maxRow, c: maxCol } });
  return XLSX.utils.sheet_to_json(sheet, { header: 1, defval: '' });
};

const cleanText = (v) => String(v ?? '').trim().replace(/\s+/g, ' ');
const normKey = (v) => cleanText(v).toLowerCase();
const toNum = (v) => {
  const s = String(v ?? '').trim();
  if (!s || s === '-') return 0;
  const n = parseFloat(s.replace(/,/g, ''));
  return Number.isFinite(n) ? n : 0;
};

// 1. Bangun map stok dari daftar-stok
const stockMap = new Map();
if (fs.existsSync(stockPath)) {
  const sRows = readFullSheet(stockPath);
  const sHeader = sRows.findIndex(r => String(r[0]).trim().toUpperCase() === 'SKU');
  if (sHeader !== -1) {
    for (const r of sRows.slice(sHeader + 1)) {
      const name = normKey(r[1]);
      if (name) stockMap.set(name, toNum(r[6]));
    }
  }
}

// 2. Baca laporan produk lengkap
const pRows = readFullSheet(prodPath);
const dataRows = pRows.slice(4).filter(r => r[1] && cleanText(r[1]) !== '' && cleanText(r[1]) !== '-');

const serviceRegex = /\b(grooming|mandi|cukur|potong kuku|scaling|treatment|vaksin|konsul|konsultasi|periksa|rawat|inap|penitipan|hotel|boarding|jasa|spa|lion cut|trim|bersih telinga|opname|steril|operasi|usg|rontgen|cek darah|add on)\b/i;
const medRegex = /\b(obat|vitamin|vit|antimun|antibiotik|injeksi|suntik|tetes|salep|sirup|kapsul|tablet|infus|cacing|kutu|scabies|jamur|diare|flu|mata|telinga|dosis|drontal|revolution|bravecto|nexgard|frontline|advocate|toltrazuril|amox|doxy|meloxi|dexa|vet)\b|\b\d+(\.\d+)?\s*(ml|mg|cc|mcg)\b/i;

const retail = [];
const medicines = [];
const services = [];
let rtlCounter = 1;

for (const r of dataRows) {
  const name = cleanText(r[1]);
  const rawCat = cleanText(r[6]).toLowerCase();
  const unit = cleanText(r[12]) || 'pcs';
  const costPrice = toNum(r[14]);
  const sellPrice = toNum(r[15]);
  const stock = stockMap.get(normKey(name)) ?? 0;

  const isService =
    rawCat.includes('grooming') ||
    rawCat.includes('jasa') ||
    rawCat.includes('layanan') ||
    rawCat.includes('hotel') ||
    unit.toLowerCase() === 'grooming' ||
    serviceRegex.test(name);

  const isMed = !isService && (rawCat.includes('obat') || rawCat.includes('vitamin') || medRegex.test(name));

  if (isService) {
    let cat = 'clinic';
    if (/(grooming|mandi|cukur|lion cut|potong kuku|trim|spa|bersih telinga|scaling|air hangat)/.test(name.toLowerCase()) || unit.toLowerCase() === 'grooming') {
      cat = 'grooming';
    } else if (/(hotel|penitipan|inap|boarding|titip)/.test(name.toLowerCase()) || rawCat.includes('hotel')) {
      cat = 'hotel';
    }
    services.push({ category: cat, name, price: sellPrice, is_active: true });
  } else if (isMed) {
    medicines.push({ name, base_unit: unit, current_stock: stock, min_stock: 0, unit_price: sellPrice });
  } else {
    const sku = `RTL-${String(rtlCounter++).padStart(4, '0')}`;
    retail.push({
      sku,
      name,
      category: rawCat && rawCat !== '-' ? rawCat : 'general',
      unit,
      current_stock: stock,
      min_stock: 0,
      cost_price: costPrice,
      selling_price: sellPrice,
      is_active: true
    });
  }
}

const toCsv = (items) => {
  if (!items.length) return '';
  const headers = Object.keys(items[0]);
  const esc = (val) => {
    const s = String(val ?? '');
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return [
    headers.join(','),
    ...items.map(item => headers.map(h => esc(item[h])).join(','))
  ].join('\n');
};

fs.writeFileSync(path.join(outDir, 'retail_products.csv'), toCsv(retail), 'utf8');
fs.writeFileSync(path.join(outDir, 'clinic_medicines.csv'), toCsv(medicines), 'utf8');
fs.writeFileSync(path.join(outDir, 'services.csv'), toCsv(services), 'utf8');

console.log('=== CLEANING LENGKAP SELESAI ===');
console.log('Total baris terbaca :', dataRows.length);
console.log('retail_products.csv :', retail.length, 'baris');
console.log('clinic_medicines.csv:', medicines.length, 'baris');
console.log('services.csv        :', services.length, 'baris');
console.log('\nContoh Retail:', retail.slice(0, 3).map(x => `${x.sku} | ${x.name} | Rp${x.selling_price} | stok ${x.current_stock}`));
console.log('Contoh Obat  :', medicines.slice(0, 3).map(x => `${x.name} | Rp${x.unit_price} | stok ${x.current_stock}`));
console.log('Contoh Jasa  :', services.slice(0, 3).map(x => `${x.category} | ${x.name} | Rp${x.price}`));
