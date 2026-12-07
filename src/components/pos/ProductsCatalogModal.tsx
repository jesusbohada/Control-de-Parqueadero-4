import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Package, Search, Plus, Upload, X, Save, AlertTriangle, CheckCircle2, Barcode, Tag } from 'lucide-react';
import {
  PosProduct, PosTax, PosCategory, PRODUCT_UNITS, PRODUCT_TYPES,
  normalizeProductInput, parseProductsCsv, CsvRow,
} from '../../services/pos/catalog';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  canManage: boolean;
}

const money = (n: number) => `$ ${Math.round(n).toLocaleString('es-CO')}`;

const EMPTY_FORM = {
  id: '', sku: '', name: '', categoryId: '', brand: '', unit: 'UND', productType: 'stock',
  taxId: 'iva-19', salePrice: '', averageCost: '', minStock: '0', barcodes: '', isActive: true,
};
type FormState = typeof EMPTY_FORM;

const TYPE_LABELS: Record<string, string> = { stock: 'Inventariable', servicio: 'Servicio (sin stock)', combo: 'Combo' };

async function api<T = any>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, { ...init, headers: { 'Content-Type': 'application/json', ...(init?.headers || {}) } });
  const data = await res.json().catch(() => ({ success: false, error: `Error ${res.status}` }));
  if (!res.ok || data.success === false) {
    const err: any = new Error(data.error || `Error ${res.status}`);
    err.details = data.errors;
    throw err;
  }
  return data;
}

const inputCls = 'min-h-[48px] w-full rounded-xl border border-slate-300 bg-white px-3.5 text-base text-slate-900 focus:outline-none focus:ring-4 focus:ring-blue-500/25 focus:border-blue-600 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100';
const labelCls = 'mb-1 block text-[13px] font-medium text-slate-600 dark:text-slate-400';
const btnSecondary = 'inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800';
const btnPrimary = 'inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-gradient-to-b from-blue-600 to-blue-700 px-5 text-sm font-bold text-white shadow-[0_14px_28px_-14px_rgba(29,78,216,.9)] hover:-translate-y-0.5 disabled:opacity-50 dark:from-blue-500 dark:to-blue-600';

export function ProductsCatalogModal({ isOpen, onClose, canManage }: Props) {
  const [products, setProducts] = useState<PosProduct[]>([]);
  const [taxes, setTaxes] = useState<PosTax[]>([]);
  const [categories, setCategories] = useState<PosCategory[]>([]);
  const [query, setQuery] = useState('');
  const [showInactive, setShowInactive] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [form, setForm] = useState<FormState | null>(null);
  const [formErrors, setFormErrors] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [newCategory, setNewCategory] = useState('');
  const [importRows, setImportRows] = useState<CsvRow[] | null>(null);
  const [importErrors, setImportErrors] = useState<string[]>([]);
  const fileRef = useRef<HTMLInputElement>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const qs = new URLSearchParams();
      if (query.trim()) qs.set('q', query.trim());
      if (showInactive) qs.set('includeInactive', '1');
      const [p, t, c] = await Promise.all([
        api<{ products: PosProduct[] }>(`/api/pos/products?${qs}`),
        api<{ taxes: PosTax[] }>('/api/pos/taxes'),
        api<{ categories: PosCategory[] }>('/api/pos/categories'),
      ]);
      setProducts(p.products);
      setTaxes(t.taxes);
      setCategories(c.categories);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, [query, showInactive]);

  useEffect(() => {
    if (!isOpen) return;
    const h = setTimeout(load, 250);
    return () => clearTimeout(h);
  }, [isOpen, load]);

  const taxName = useMemo(() => new Map(taxes.map(t => [t.id, t.name])), [taxes]);
  const catName = useMemo(() => new Map(categories.map(c => [c.id, c.name])), [categories]);

  if (!isOpen) return null;

  const openNew = () => { setForm({ ...EMPTY_FORM }); setFormErrors([]); setNotice(''); };
  const openEdit = (p: PosProduct) => {
    setForm({
      id: p.id, sku: p.sku, name: p.name, categoryId: p.categoryId || '', brand: p.brand || '', unit: p.unit,
      productType: p.productType, taxId: p.taxId || '', salePrice: String(p.salePrice), averageCost: String(p.averageCost),
      minStock: String(p.minStock), barcodes: p.barcodes.map(b => (b.packFactor !== 1 ? `${b.barcode}*${b.packFactor}` : b.barcode)).join(', '),
      isActive: p.isActive,
    });
    setFormErrors([]);
    setNotice('');
  };

  const formToInput = (f: FormState) => ({
    ...f,
    categoryId: f.categoryId || null,
    taxId: f.taxId || null,
    barcodes: f.barcodes.split(/[,\n]/).map(s => s.trim()).filter(Boolean).map(s => {
      const [code, factor] = s.split('*');
      return { barcode: code, packFactor: factor ? Number(factor) : 1 };
    }),
  });

  const save = async () => {
    if (!form) return;
    const input = formToInput(form);
    const local = normalizeProductInput(input, { knownTaxIds: taxes.map(t => t.id) });
    if (!local.ok) { setFormErrors(local.errors); return; }
    setSaving(true);
    try {
      await api('/api/pos/products', { method: 'POST', body: JSON.stringify(input) });
      setNotice(`Producto "${form.name.trim()}" guardado.`);
      setForm(null);
      await load();
    } catch (e: any) {
      setFormErrors(e.details || [e.message]);
    } finally {
      setSaving(false);
    }
  };

  const addCategory = async () => {
    const name = newCategory.trim();
    if (!name) return;
    try {
      const r = await api<{ category: PosCategory }>('/api/pos/categories', { method: 'POST', body: JSON.stringify({ name }) });
      setCategories(prev => [...prev, r.category].sort((a, b) => a.name.localeCompare(b.name)));
      setForm(f => (f ? { ...f, categoryId: r.category.id } : f));
      setNewCategory('');
    } catch (e: any) {
      setFormErrors([e.message]);
    }
  };

  const onPickFile = async (file?: File) => {
    if (!file) return;
    setNotice('');
    const { rows, errors } = parseProductsCsv(await file.text());
    const rowErrors: string[] = [];
    for (const r of rows) {
      const v = normalizeProductInput(r.data, { knownTaxIds: taxes.map(t => t.id) });
      if (!v.ok) rowErrors.push(`Línea ${r.line}: ${v.errors.join(' ')}`);
    }
    setImportRows(rows);
    setImportErrors([...errors, ...rowErrors]);
    if (fileRef.current) fileRef.current.value = '';
  };

  const confirmImport = async () => {
    if (!importRows?.length) return;
    setSaving(true);
    try {
      const r = await api<{ imported: number; newCategories: number }>('/api/pos/products/import', { method: 'POST', body: JSON.stringify({ rows: importRows }) });
      setNotice(`Importación lista: ${r.imported} producto(s)${r.newCategories ? ` y ${r.newCategories} categoría(s) nueva(s)` : ''}.`);
      setImportRows(null);
      setImportErrors([]);
      await load();
    } catch (e: any) {
      setImportErrors(e.details || [e.message]);
    } finally {
      setSaving(false);
    }
  };

  const set = (k: keyof FormState, v: any) => setForm(f => (f ? { ...f, [k]: v } : f));

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-3 backdrop-blur-sm md:p-6" role="dialog" aria-modal="true" aria-label="Catálogo de productos">
      <div className="wz-surface flex max-h-full w-full max-w-6xl flex-col overflow-hidden rounded-[22px] border border-slate-900/[0.06] bg-white shadow-[0_24px_48px_-28px_rgba(15,23,42,.35)] dark:border-white/[0.07] dark:bg-slate-900">
        {/* Encabezado */}
        <div className="flex items-center gap-3 border-b border-slate-200/70 px-5 pb-4 pt-5 dark:border-slate-800">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-slate-800 to-slate-950 text-white dark:from-slate-700 dark:to-slate-800">
            <Package className="h-5 w-5" />
          </div>
          <div className="min-w-0 flex-1">
            <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">Catálogo de productos</h2>
            <p className="text-[13px] text-slate-600 dark:text-slate-400">Tienda · productos, códigos de barras, precios e impuestos</p>
          </div>
          <button type="button" onClick={onClose} className="flex h-11 w-11 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800" aria-label="Cerrar">
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Barra de acciones */}
        <div className="flex flex-wrap items-center gap-3 px-5 py-4">
          <div className="relative min-w-[240px] flex-1">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              autoFocus
              value={query}
              onChange={e => setQuery(e.target.value)}
              placeholder="Buscar por nombre, SKU o código de barras…"
              className={`${inputCls} pl-10`}
            />
          </div>
          <label className="flex min-h-[44px] items-center gap-2 text-sm text-slate-700 dark:text-slate-300">
            <input type="checkbox" checked={showInactive} onChange={e => setShowInactive(e.target.checked)} className="h-4 w-4" />
            Ver inactivos
          </label>
          {canManage && (
            <>
              <input ref={fileRef} type="file" accept=".csv,text/csv" className="hidden" onChange={e => onPickFile(e.target.files?.[0])} />
              <button type="button" className={btnSecondary} onClick={() => fileRef.current?.click()}>
                <Upload className="h-4 w-4" /> Importar CSV
              </button>
              <button type="button" className={btnPrimary} onClick={openNew}>
                <Plus className="h-4 w-4" /> Nuevo producto
              </button>
            </>
          )}
        </div>

        {(error || notice) && (
          <div className="px-5 pb-3">
            {error && (
              <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-3 text-sm text-rose-900 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-200">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /> {error}
              </div>
            )}
            {notice && (
              <div className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-3 text-sm text-emerald-900 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-200">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" /> {notice}
              </div>
            )}
          </div>
        )}

        {/* Vista previa de importación */}
        {importRows && (
          <div className="mx-5 mb-4 rounded-2xl border border-slate-200 p-4 dark:border-slate-700">
            <div className="mb-2 flex flex-wrap items-center gap-3">
              <p className="flex-1 text-sm font-semibold text-slate-800 dark:text-slate-100">
                {importRows.length} fila(s) leídas del archivo. Un SKU que ya existe actualiza ese producto.
              </p>
              <button type="button" className={btnSecondary} onClick={() => { setImportRows(null); setImportErrors([]); }}>Cancelar</button>
              <button type="button" className={btnPrimary} disabled={saving || importErrors.length > 0 || !importRows.length} onClick={confirmImport}>
                <Upload className="h-4 w-4" /> Importar {importRows.length}
              </button>
            </div>
            {importErrors.length > 0 ? (
              <div className="max-h-40 overflow-auto rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-3 text-sm text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
                <p className="mb-1 font-semibold">Corrija estas filas y vuelva a cargar el archivo (no se importa nada mientras haya errores):</p>
                <ul className="list-disc pl-5">{importErrors.slice(0, 50).map((e, i) => <li key={i}>{e}</li>)}</ul>
              </div>
            ) : (
              <p className="text-[13px] text-slate-600 dark:text-slate-400">
                Columnas reconocidas: sku, nombre, código de barras (varios con |), precio, costo, iva, categoría, marca, unidad, mínimo.
              </p>
            )}
          </div>
        )}

        {/* Formulario */}
        {form && (
          <div className="mx-5 mb-4 rounded-2xl border border-blue-200 bg-blue-50/40 p-4 dark:border-blue-500/30 dark:bg-blue-500/5">
            <h3 className="mb-3 font-display text-base font-bold text-slate-900 dark:text-white">{form.id ? 'Editar producto' : 'Nuevo producto'}</h3>
            <div className="grid grid-cols-1 gap-3 md:grid-cols-4">
              <div className="md:col-span-2">
                <label className={labelCls}>Nombre *</label>
                <input className={inputCls} value={form.name} onChange={e => set('name', e.target.value)} />
              </div>
              <div>
                <label className={labelCls}>SKU (código interno) *</label>
                <input className={`${inputCls} font-mono`} value={form.sku} onChange={e => set('sku', e.target.value)} />
              </div>
              <div>
                <label className={labelCls}>Marca</label>
                <input className={inputCls} value={form.brand} onChange={e => set('brand', e.target.value)} />
              </div>
              <div className="md:col-span-2">
                <label className={labelCls}>Códigos de barras (separados por coma; presentación: CODIGO*12)</label>
                <input className={`${inputCls} font-mono`} value={form.barcodes} onChange={e => set('barcodes', e.target.value)} placeholder="7701234567890, 7701234567999*12" />
              </div>
              <div>
                <label className={labelCls}>Precio de venta (IVA incluido)</label>
                <input className={`${inputCls} tabular-nums`} inputMode="decimal" value={form.salePrice} onChange={e => set('salePrice', e.target.value)} />
              </div>
              <div>
                <label className={labelCls}>Costo (sin IVA)</label>
                <input className={`${inputCls} tabular-nums`} inputMode="decimal" value={form.averageCost} onChange={e => set('averageCost', e.target.value)} />
              </div>
              <div>
                <label className={labelCls}>Impuesto</label>
                <select className={inputCls} value={form.taxId} onChange={e => set('taxId', e.target.value)}>
                  <option value="">Sin impuesto</option>
                  {taxes.filter(t => t.isActive).map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
                </select>
              </div>
              <div>
                <label className={labelCls}>Categoría</label>
                <select className={inputCls} value={form.categoryId} onChange={e => set('categoryId', e.target.value)}>
                  <option value="">Sin categoría</option>
                  {categories.filter(c => c.isActive).map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </div>
              <div>
                <label className={labelCls}>Nueva categoría</label>
                <div className="flex gap-2">
                  <input className={inputCls} value={newCategory} onChange={e => setNewCategory(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); addCategory(); } }} />
                  <button type="button" className={btnSecondary} onClick={addCategory} aria-label="Agregar categoría"><Tag className="h-4 w-4" /></button>
                </div>
              </div>
              <div>
                <label className={labelCls}>Unidad</label>
                <select className={inputCls} value={form.unit} onChange={e => set('unit', e.target.value)}>
                  {PRODUCT_UNITS.map(u => <option key={u} value={u}>{u}</option>)}
                </select>
              </div>
              <div>
                <label className={labelCls}>Tipo</label>
                <select className={inputCls} value={form.productType} onChange={e => set('productType', e.target.value)}>
                  {PRODUCT_TYPES.map(t => <option key={t} value={t}>{TYPE_LABELS[t]}</option>)}
                </select>
              </div>
              <div>
                <label className={labelCls}>Stock mínimo (alerta)</label>
                <input className={`${inputCls} tabular-nums`} inputMode="decimal" value={form.minStock} onChange={e => set('minStock', e.target.value)} />
              </div>
              <label className="flex min-h-[48px] items-center gap-2 self-end text-sm text-slate-700 dark:text-slate-300">
                <input type="checkbox" checked={form.isActive} onChange={e => set('isActive', e.target.checked)} className="h-4 w-4" />
                Activo (se puede vender)
              </label>
            </div>
            {formErrors.length > 0 && (
              <div className="mt-3 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-3 text-sm text-rose-900 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-200">
                {formErrors.map((e, i) => <p key={i}>{e}</p>)}
              </div>
            )}
            <div className="mt-4 flex justify-end gap-3">
              <button type="button" className={btnSecondary} onClick={() => setForm(null)}>Cancelar</button>
              <button type="button" className={btnPrimary} disabled={saving} onClick={save}>
                <Save className="h-4 w-4" /> {saving ? 'Guardando…' : 'Guardar'}
              </button>
            </div>
          </div>
        )}

        {/* Lista */}
        <div className="min-h-0 flex-1 overflow-auto px-5 pb-5">
          <table className="w-full text-sm">
            <thead className="sticky top-0 bg-slate-50 text-left text-[13px] font-medium text-slate-600 dark:bg-slate-800/60 dark:text-slate-400">
              <tr>
                <th className="px-4 py-3">Producto</th>
                <th className="px-4 py-3">SKU / Códigos</th>
                <th className="px-4 py-3">Categoría</th>
                <th className="px-4 py-3">Impuesto</th>
                <th className="px-4 py-3 text-right">Precio</th>
                <th className="px-4 py-3 text-right">Costo</th>
                <th className="px-4 py-3 text-right">Margen</th>
              </tr>
            </thead>
            <tbody>
              {products.map(p => {
                const tax = taxes.find(t => t.id === p.taxId);
                const base = tax ? p.salePrice / (1 + tax.rate / 100) : p.salePrice;
                const margin = base > 0 ? ((base - p.averageCost) / base) * 100 : 0;
                return (
                  <tr
                    key={p.id}
                    onClick={() => canManage && openEdit(p)}
                    className={`border-t border-slate-200 dark:border-slate-800 ${canManage ? 'cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/50' : ''} ${p.isActive ? '' : 'opacity-50'}`}
                  >
                    <td className="px-4 py-3">
                      <div className="font-semibold text-slate-900 dark:text-slate-100">{p.name}</div>
                      <div className="text-xs text-slate-500">{[p.brand, p.unit, TYPE_LABELS[p.productType]].filter(Boolean).join(' · ')}{p.isActive ? '' : ' · Inactivo'}</div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-mono text-slate-800 dark:text-slate-200">{p.sku}</div>
                      {p.barcodes.length > 0 && (
                        <div className="flex items-center gap-1 font-mono text-xs text-slate-500">
                          <Barcode className="h-3 w-3" /> {p.barcodes.map(b => b.barcode).join(', ')}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3 text-slate-700 dark:text-slate-300">{(p.categoryId && catName.get(p.categoryId)) || '—'}</td>
                    <td className="px-4 py-3 text-slate-700 dark:text-slate-300">{(p.taxId && taxName.get(p.taxId)) || 'Sin impuesto'}</td>
                    <td className="px-4 py-3 text-right font-semibold tabular-nums text-slate-900 dark:text-slate-100">{money(p.salePrice)}</td>
                    <td className="px-4 py-3 text-right tabular-nums text-slate-700 dark:text-slate-300">{money(p.averageCost)}</td>
                    <td className={`px-4 py-3 text-right tabular-nums ${margin < 0 ? 'text-rose-700 dark:text-rose-300' : 'text-slate-700 dark:text-slate-300'}`}>
                      {p.averageCost > 0 ? `${margin.toFixed(1)} %` : '—'}
                    </td>
                  </tr>
                );
              })}
              {!loading && products.length === 0 && !error && (
                <tr>
                  <td colSpan={7} className="px-4 py-10 text-center text-slate-500">
                    {query ? 'Ningún producto coincide con la búsqueda.' : 'Aún no hay productos. Cree uno o importe un archivo CSV.'}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
          {loading && <p className="py-4 text-center text-sm text-slate-500">Cargando…</p>}
        </div>
      </div>
    </div>
  );
}
