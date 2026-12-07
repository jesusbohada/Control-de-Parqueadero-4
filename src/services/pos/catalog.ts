/**
 * POS de tienda — reglas del catálogo de productos (sin React ni BD, para poder probarlas).
 * Se usan tanto en el servidor (validación final) como en la pantalla (validación previa).
 */

export type PosProductType = 'stock' | 'servicio' | 'combo';

export interface PosTax { id: string; name: string; kind: string; rate: number; pucAccount?: string; isActive: boolean }
export interface PosCategory { id: string; name: string; parentId?: string | null; isActive: boolean }
export interface PosBarcode { barcode: string; packFactor: number }

export interface PosProduct {
  id: string;
  sku: string;
  name: string;
  categoryId?: string | null;
  brand?: string;
  unit: string;
  productType: PosProductType;
  taxId?: string | null;
  salePrice: number;      // pesos, IVA incluido
  averageCost: number;    // pesos, sin IVA
  minStock: number;
  tracksLots: boolean;
  isActive: boolean;
  barcodes: PosBarcode[];
}

export const PRODUCT_TYPES: PosProductType[] = ['stock', 'servicio', 'combo'];
export const PRODUCT_UNITS = ['UND', 'KG', 'GR', 'LT', 'ML', 'MT', 'CAJA', 'PAQ'];

/** Convierte pesos (número o texto "1.234,50" / "1234.5") a centavos enteros. NaN si no es válido. */
export function toCents(value: unknown): number {
  if (typeof value === 'number') return Number.isFinite(value) ? Math.round(value * 100) : NaN;
  if (typeof value !== 'string') return NaN;
  let t = value.trim().replace(/\$|\s/g, '');
  if (!t) return NaN;
  // Formato colombiano: punto de miles y coma decimal.
  if (t.includes(',')) t = t.replace(/\./g, '').replace(',', '.');
  else if (/^\d{1,3}(\.\d{3})+$/.test(t)) t = t.replace(/\./g, '');
  if (!/^-?\d+(\.\d+)?$/.test(t)) return NaN;
  return Math.round(Number(t) * 100);
}

export const fromCents = (cents: number): number => cents / 100;

const clean = (v: unknown, max: number): string => (typeof v === 'string' ? v : v == null ? '' : String(v)).trim().slice(0, max);

/** Código de barras: solo letras, dígitos y guiones, sin espacios. */
export const normalizeBarcode = (v: unknown): string => clean(v, 64).replace(/\s+/g, '').toUpperCase();

export interface ValidationResult<T> { ok: boolean; value?: T; errors: string[] }

/**
 * Valida y normaliza un producto recibido de la pantalla, la API o un CSV.
 * `knownTaxIds` permite rechazar impuestos inexistentes cuando se conocen.
 */
export function normalizeProductInput(input: any, opts: { knownTaxIds?: string[]; newId?: () => string } = {}): ValidationResult<PosProduct> {
  const errors: string[] = [];
  const name = clean(input?.name, 255);
  const sku = clean(input?.sku, 60).toUpperCase();
  if (!name) errors.push('El nombre es obligatorio.');
  if (!sku) errors.push('El código interno (SKU) es obligatorio.');

  const productType: PosProductType = PRODUCT_TYPES.includes(input?.productType) ? input.productType : 'stock';
  const unit = clean(input?.unit, 20).toUpperCase() || 'UND';

  const priceCents = toCents(input?.salePrice ?? 0);
  if (!Number.isFinite(priceCents) || priceCents < 0) errors.push('El precio de venta debe ser un número mayor o igual a 0.');
  const costCents = toCents(input?.averageCost ?? 0);
  if (!Number.isFinite(costCents) || costCents < 0) errors.push('El costo debe ser un número mayor o igual a 0.');
  const minStock = Number(input?.minStock ?? 0);
  if (!Number.isFinite(minStock) || minStock < 0) errors.push('El stock mínimo debe ser mayor o igual a 0.');

  const taxId = clean(input?.taxId, 100) || null;
  if (taxId && opts.knownTaxIds && !opts.knownTaxIds.includes(taxId)) errors.push(`El impuesto "${taxId}" no existe.`);

  const rawCodes: any[] = Array.isArray(input?.barcodes) ? input.barcodes : [];
  const seen = new Set<string>();
  const barcodes: PosBarcode[] = [];
  for (const b of rawCodes) {
    const code = normalizeBarcode(typeof b === 'string' ? b : b?.barcode);
    if (!code || seen.has(code)) continue;
    const factor = Number(typeof b === 'object' && b ? b.packFactor ?? 1 : 1);
    if (!Number.isFinite(factor) || factor <= 0) { errors.push(`El factor del código ${code} debe ser mayor que 0.`); continue; }
    seen.add(code);
    barcodes.push({ barcode: code, packFactor: factor });
  }

  if (errors.length) return { ok: false, errors };
  return {
    ok: true,
    errors,
    value: {
      id: clean(input?.id, 100) || (opts.newId ? opts.newId() : `prod-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`),
      sku,
      name,
      categoryId: clean(input?.categoryId, 100) || null,
      brand: clean(input?.brand, 120),
      unit,
      productType,
      taxId,
      salePrice: fromCents(priceCents),
      averageCost: fromCents(costCents),
      minStock,
      tracksLots: Boolean(input?.tracksLots),
      isActive: input?.isActive !== false,
      barcodes,
    },
  };
}

/** Divide una línea CSV respetando comillas. Acepta coma o punto y coma como separador. */
export function splitCsvLine(line: string, sep: string): string[] {
  const out: string[] = [];
  let cur = '';
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (quoted) {
      if (ch === '"' && line[i + 1] === '"') { cur += '"'; i++; }
      else if (ch === '"') quoted = false;
      else cur += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === sep) { out.push(cur); cur = ''; }
    else cur += ch;
  }
  out.push(cur);
  return out.map(s => s.trim());
}

const CSV_COLUMNS: Record<string, string> = {
  sku: 'sku', codigo: 'sku', 'código': 'sku',
  nombre: 'name', name: 'name', producto: 'name',
  barras: 'barcodes', 'codigo de barras': 'barcodes', 'código de barras': 'barcodes', barcode: 'barcodes',
  precio: 'salePrice', 'precio venta': 'salePrice', price: 'salePrice',
  costo: 'averageCost', cost: 'averageCost',
  impuesto: 'taxId', iva: 'taxId', tax: 'taxId',
  categoria: 'categoryName', 'categoría': 'categoryName', category: 'categoryName',
  marca: 'brand', brand: 'brand',
  unidad: 'unit', unit: 'unit',
  minimo: 'minStock', 'mínimo': 'minStock', 'stock minimo': 'minStock', 'stock mínimo': 'minStock',
};

/** Traduce "19", "19%", "IVA 19" o "iva-19" al id de impuesto. */
export function taxIdFromText(v: string): string | null {
  const t = v.trim().toLowerCase();
  if (!t) return null;
  if (/^(iva|inc)-\d+$/.test(t)) return t;
  const m = t.match(/(\d+)/);
  if (!m) return null;
  return `${t.includes('inc') || t.includes('consumo') ? 'inc' : 'iva'}-${m[1]}`;
}

export interface CsvRow { line: number; data: Record<string, any> }

/**
 * Lee un CSV de productos (primera fila = encabezados). Devuelve filas crudas con su número
 * de línea; la validación de cada una la hace `normalizeProductInput`.
 * Varios códigos de barras en una celda se separan con "|".
 */
export function parseProductsCsv(text: string): { rows: CsvRow[]; errors: string[] } {
  const lines = text.replace(/^﻿/, '').split(/\r?\n/);
  const headerLine = lines.findIndex(l => l.trim());
  if (headerLine < 0) return { rows: [], errors: ['El archivo está vacío.'] };
  const sep = (lines[headerLine].match(/;/g)?.length || 0) > (lines[headerLine].match(/,/g)?.length || 0) ? ';' : ',';
  const headers = splitCsvLine(lines[headerLine], sep).map(h => CSV_COLUMNS[h.toLowerCase()] || '');
  if (!headers.includes('name') || !headers.includes('sku')) {
    return { rows: [], errors: ['El archivo debe tener al menos las columnas "sku" y "nombre".'] };
  }
  const rows: CsvRow[] = [];
  for (let i = headerLine + 1; i < lines.length; i++) {
    if (!lines[i].trim()) continue;
    const cells = splitCsvLine(lines[i], sep);
    const data: Record<string, any> = {};
    headers.forEach((key, idx) => {
      if (!key) return;
      const val = cells[idx] ?? '';
      if (key === 'barcodes') data.barcodes = val.split('|').map(s => s.trim()).filter(Boolean);
      else if (key === 'taxId') data.taxId = taxIdFromText(val);
      else data[key] = val;
    });
    rows.push({ line: i + 1, data });
  }
  return { rows, errors: [] };
}
