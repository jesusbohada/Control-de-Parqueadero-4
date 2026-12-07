import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Boxes, Search, X, AlertTriangle, CheckCircle2, History, SlidersHorizontal, ClipboardCheck, Trash2, ShieldCheck } from 'lucide-react';
import type { PosProduct } from '../../services/pos/catalog';
import { MOVEMENT_LABELS, StockMovementType } from '../../services/pos/stock';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  canAdjust: boolean;
}

interface StockItem {
  productId: string; sku: string; name: string; unit: string; quantity: number; minStock: number;
  averageCost: number; value: number; low: boolean; negative: boolean;
}
interface Movement {
  id: string; type: StockMovementType; quantity: number; balanceAfter: number; unitCost: number;
  notes: string; operator: string; createdAt: string;
}
interface DocLine { productId: string; name: string; unit: string; system: number; value: string }

type Tab = 'stock' | 'kardex' | 'adjust' | 'count';

const money = (n: number) => `$ ${Math.round(n).toLocaleString('es-CO')}`;
const qty = (n: number) => n.toLocaleString('es-CO', { maximumFractionDigits: 3 });

async function api<T = any>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, { ...init, headers: { 'Content-Type': 'application/json', ...(init?.headers || {}) } });
  const data = await res.json().catch(() => ({ success: false, error: `Error ${res.status}` }));
  if (!res.ok || data.success === false) throw Object.assign(new Error(data.error || `Error ${res.status}`), { status: res.status });
  return data;
}

const inputCls = 'min-h-[48px] w-full rounded-xl border border-slate-300 bg-white px-3.5 text-base text-slate-900 focus:outline-none focus:ring-4 focus:ring-blue-500/25 focus:border-blue-600 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100';
const btnSecondary = 'inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800';
const btnPrimary = 'inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-gradient-to-b from-blue-600 to-blue-700 px-5 text-sm font-bold text-white shadow-[0_14px_28px_-14px_rgba(29,78,216,.9)] hover:-translate-y-0.5 disabled:opacity-50 dark:from-blue-500 dark:to-blue-600';
const tabCls = (on: boolean) => `inline-flex min-h-[44px] items-center gap-2 rounded-lg px-4 text-sm font-semibold ${on ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900' : 'text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'}`;

export function InventoryModal({ isOpen, onClose, canAdjust }: Props) {
  const [tab, setTab] = useState<Tab>('stock');
  const [items, setItems] = useState<StockItem[]>([]);
  const [summary, setSummary] = useState({ products: 0, low: 0, negative: 0, value: 0 });
  const [reasons, setReasons] = useState<string[]>([]);
  const [query, setQuery] = useState('');
  const [lowOnly, setLowOnly] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [kardexProduct, setKardexProduct] = useState<StockItem | null>(null);
  const [movements, setMovements] = useState<Movement[]>([]);
  const [docLines, setDocLines] = useState<DocLine[]>([]);
  const [reason, setReason] = useState('');
  const [notes, setNotes] = useState('');
  const [scan, setScan] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setError('');
    try {
      const qs = new URLSearchParams();
      if (query.trim()) qs.set('q', query.trim());
      if (lowOnly) qs.set('lowOnly', '1');
      const r = await api<{ items: StockItem[]; summary: typeof summary; reasons: string[] }>(`/api/pos/inventory?${qs}`);
      setItems(r.items);
      setSummary(r.summary);
      setReasons(r.reasons);
    } catch (e: any) {
      setError(e.message);
    }
  }, [query, lowOnly]);

  useEffect(() => {
    if (!isOpen) return;
    const h = setTimeout(load, 250);
    return () => clearTimeout(h);
  }, [isOpen, load]);

  const stockById = useMemo(() => new Map(items.map(i => [i.productId, i])), [items]);

  if (!isOpen) return null;

  const openKardex = async (it: StockItem) => {
    setKardexProduct(it);
    setTab('kardex');
    setMovements([]);
    try {
      const r = await api<{ movements: Movement[] }>(`/api/pos/inventory/kardex/${encodeURIComponent(it.productId)}`);
      setMovements(r.movements);
    } catch (e: any) {
      setError(e.message);
    }
  };

  const startDoc = (t: 'adjust' | 'count') => {
    setTab(t);
    setDocLines([]);
    setReason('');
    setNotes('');
    setNotice('');
    setError('');
  };

  const addToDoc = async () => {
    const term = scan.trim();
    if (!term) return;
    setError('');
    let product: PosProduct | null = null;
    try {
      product = (await api<{ product: PosProduct }>(`/api/pos/products/by-barcode/${encodeURIComponent(term)}`)).product;
    } catch (e: any) {
      if (e.status !== 404) { setError(e.message); return; }
      const s = await api<{ products: PosProduct[] }>(`/api/pos/products?q=${encodeURIComponent(term)}&limit=5`).catch(() => ({ products: [] as PosProduct[] }));
      product = s.products.find(p => p.productType === 'stock') || null;
    }
    if (!product) { setError(`No se encontró "${term}".`); return; }
    if (product.productType !== 'stock') { setError(`${product.name} no maneja inventario.`); return; }
    if (docLines.some(l => l.productId === product!.id)) { setError(`${product.name} ya está en la lista.`); setScan(''); return; }
    setDocLines(prev => [...prev, { productId: product!.id, name: product!.name, unit: product!.unit, system: stockById.get(product!.id)?.quantity ?? 0, value: '' }]);
    setScan('');
  };

  const submitDoc = async () => {
    const isCount = tab === 'count';
    const parsed = docLines.map(l => ({ productId: l.productId, n: l.value.trim() === '' ? NaN : Number(l.value.replace(',', '.')) }));
    const lines = parsed.map(l => ({ productId: l.productId, [isCount ? 'counted' : 'quantity']: l.n }));
    if (parsed.some(l => !Number.isFinite(l.n))) {
      setError('Complete la cantidad de todas las líneas.');
      return;
    }
    if (!isCount && !reason) { setError('Elija el motivo del ajuste.'); return; }
    setBusy(true);
    setError('');
    try {
      const r = await api<{ results: any[] }>(`/api/pos/inventory/${isCount ? 'counts' : 'adjustments'}`, {
        method: 'POST', body: JSON.stringify({ lines, reason, notes }),
      });
      const diffs = isCount ? r.results.filter(x => x.difference !== 0).length : r.results.length;
      setNotice(isCount ? `Conteo registrado: ${diffs} producto(s) con diferencia.` : `Ajuste registrado en ${diffs} producto(s).`);
      setDocLines([]);
      setTab('stock');
      await load();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  const verify = async () => {
    try {
      const r = await api<{ ok: boolean; mismatches: any[] }>('/api/pos/inventory/verify');
      if (r.ok) setNotice('Verificación correcta: todas las existencias coinciden con el libro de movimientos.');
      else setError(`${r.mismatches.length} existencia(s) no coinciden con el libro. Avise a soporte.`);
    } catch (e: any) {
      setError(e.message);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-2 backdrop-blur-sm md:p-5" role="dialog" aria-modal="true" aria-label="Inventario">
      <div className="wz-surface flex h-full max-h-[900px] w-full max-w-6xl flex-col overflow-hidden rounded-[22px] border border-slate-900/[0.06] bg-white shadow-[0_24px_48px_-28px_rgba(15,23,42,.35)] dark:border-white/[0.07] dark:bg-slate-900">
        <div className="flex items-center gap-3 border-b border-slate-200/70 px-5 pb-4 pt-5 dark:border-slate-800">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-slate-800 to-slate-950 text-white dark:from-slate-700 dark:to-slate-800">
            <Boxes className="h-5 w-5" />
          </div>
          <div className="min-w-0 flex-1">
            <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">Inventario de la tienda</h2>
            <p className="text-[13px] text-slate-600 dark:text-slate-400">Las existencias solo cambian por movimientos registrados (ventas, ajustes, conteos)</p>
          </div>
          <button type="button" onClick={onClose} className="flex h-11 w-11 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800" aria-label="Cerrar">
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-3 px-5 py-4">
          <div className="inline-flex flex-wrap rounded-xl border border-slate-200 bg-white p-1 dark:border-slate-700 dark:bg-slate-900">
            <button type="button" className={tabCls(tab === 'stock')} onClick={() => setTab('stock')}><Boxes className="h-4 w-4" /> Existencias</button>
            <button type="button" className={tabCls(tab === 'kardex')} onClick={() => setTab('kardex')}><History className="h-4 w-4" /> Kardex</button>
            {canAdjust && <button type="button" className={tabCls(tab === 'adjust')} onClick={() => startDoc('adjust')}><SlidersHorizontal className="h-4 w-4" /> Ajuste</button>}
            {canAdjust && <button type="button" className={tabCls(tab === 'count')} onClick={() => startDoc('count')}><ClipboardCheck className="h-4 w-4" /> Conteo físico</button>}
          </div>
          {canAdjust && tab === 'stock' && (
            <button type="button" className={btnSecondary} onClick={verify}><ShieldCheck className="h-4 w-4" /> Verificar libro</button>
          )}
        </div>

        {(error || notice) && (
          <div className="px-5 pb-3">
            {error && <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-3 text-sm text-rose-900 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-200"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /> {error}</div>}
            {notice && <div className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-3 text-sm text-emerald-900 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-200"><CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" /> {notice}</div>}
          </div>
        )}

        <div className="min-h-0 flex-1 overflow-auto px-5 pb-5">
          {tab === 'stock' && (
            <>
              <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-4">
                {[
                  { label: 'Productos', value: String(summary.products), cls: '' },
                  { label: 'Bajo el mínimo', value: String(summary.low), cls: summary.low ? 'bg-amber-50 border-amber-200 dark:bg-amber-500/10 dark:border-amber-500/30' : '' },
                  { label: 'En negativo', value: String(summary.negative), cls: summary.negative ? 'bg-rose-50 border-rose-200 dark:bg-rose-500/10 dark:border-rose-500/30' : '' },
                  { label: 'Valor a costo', value: money(summary.value), cls: '' },
                ].map(k => (
                  <div key={k.label} className={`wz-surface rounded-2xl border border-slate-900/[0.06] bg-white px-4 py-3.5 dark:border-white/[0.07] dark:bg-slate-900 ${k.cls}`}>
                    <div className="text-[13px] font-medium text-slate-600 dark:text-slate-400">{k.label}</div>
                    <div className="font-display text-2xl font-bold tabular-nums text-slate-900 dark:text-white">{k.value}</div>
                  </div>
                ))}
              </div>
              <div className="mb-3 flex flex-wrap items-center gap-3">
                <div className="relative min-w-[240px] flex-1">
                  <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input value={query} onChange={e => setQuery(e.target.value)} placeholder="Buscar producto o SKU…" className={`${inputCls} pl-10`} />
                </div>
                <label className="flex min-h-[44px] items-center gap-2 text-sm text-slate-700 dark:text-slate-300">
                  <input type="checkbox" checked={lowOnly} onChange={e => setLowOnly(e.target.checked)} className="h-4 w-4" /> Solo bajos o negativos
                </label>
              </div>
              <table className="w-full text-sm">
                <thead className="sticky top-0 bg-slate-50 text-left text-[13px] font-medium text-slate-600 dark:bg-slate-800/60 dark:text-slate-400">
                  <tr><th className="px-4 py-3">Producto</th><th className="px-4 py-3 text-right">Existencia</th><th className="px-4 py-3 text-right">Mínimo</th><th className="px-4 py-3 text-right">Costo prom.</th><th className="px-4 py-3 text-right">Valor</th></tr>
                </thead>
                <tbody>
                  {items.map(i => (
                    <tr key={i.productId} onClick={() => openKardex(i)} className="cursor-pointer border-t border-slate-200 hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-800/50">
                      <td className="px-4 py-3"><div className="font-semibold text-slate-900 dark:text-slate-100">{i.name}</div><div className="font-mono text-xs text-slate-500">{i.sku}</div></td>
                      <td className={`px-4 py-3 text-right font-semibold tabular-nums ${i.negative ? 'text-rose-700 dark:text-rose-300' : i.low ? 'text-amber-700 dark:text-amber-300' : 'text-slate-900 dark:text-slate-100'}`}>
                        {qty(i.quantity)} {i.unit}{i.negative ? ' · negativo' : i.low ? ' · bajo' : ''}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums text-slate-700 dark:text-slate-300">{i.minStock ? qty(i.minStock) : '—'}</td>
                      <td className="px-4 py-3 text-right tabular-nums text-slate-700 dark:text-slate-300">{money(i.averageCost)}</td>
                      <td className="px-4 py-3 text-right tabular-nums text-slate-700 dark:text-slate-300">{money(i.value)}</td>
                    </tr>
                  ))}
                  {items.length === 0 && !error && <tr><td colSpan={5} className="px-4 py-10 text-center text-slate-500">No hay productos inventariables{lowOnly ? ' bajo el mínimo' : ''}.</td></tr>}
                </tbody>
              </table>
            </>
          )}

          {tab === 'kardex' && (
            !kardexProduct ? (
              <p className="py-10 text-center text-slate-500">Elija un producto en Existencias para ver su kardex.</p>
            ) : (
              <>
                <h3 className="mb-3 font-display text-lg font-bold text-slate-900 dark:text-white">{kardexProduct.name} · existencia {qty(kardexProduct.quantity)} {kardexProduct.unit}</h3>
                <table className="w-full text-sm">
                  <thead className="sticky top-0 bg-slate-50 text-left text-[13px] font-medium text-slate-600 dark:bg-slate-800/60 dark:text-slate-400">
                    <tr><th className="px-4 py-3">Fecha</th><th className="px-4 py-3">Movimiento</th><th className="px-4 py-3 text-right">Cantidad</th><th className="px-4 py-3 text-right">Saldo</th><th className="px-4 py-3">Detalle</th></tr>
                  </thead>
                  <tbody>
                    {movements.map(m => (
                      <tr key={m.id} className="border-t border-slate-200 dark:border-slate-800">
                        <td className="px-4 py-3 tabular-nums text-slate-700 dark:text-slate-300">{new Date(m.createdAt).toLocaleString('es-CO')}</td>
                        <td className="px-4 py-3 text-slate-900 dark:text-slate-100">{MOVEMENT_LABELS[m.type] || m.type}</td>
                        <td className={`px-4 py-3 text-right font-semibold tabular-nums ${m.quantity < 0 ? 'text-rose-700 dark:text-rose-300' : 'text-emerald-700 dark:text-emerald-300'}`}>{m.quantity > 0 ? '+' : ''}{qty(m.quantity)}</td>
                        <td className="px-4 py-3 text-right tabular-nums text-slate-900 dark:text-slate-100">{qty(m.balanceAfter)}</td>
                        <td className="px-4 py-3 text-slate-600 dark:text-slate-400">{[m.notes, m.operator].filter(Boolean).join(' · ')}</td>
                      </tr>
                    ))}
                    {movements.length === 0 && <tr><td colSpan={5} className="px-4 py-10 text-center text-slate-500">Sin movimientos todavía.</td></tr>}
                  </tbody>
                </table>
              </>
            )
          )}

          {(tab === 'adjust' || tab === 'count') && (
            <div className="flex flex-col gap-3">
              <div className="rounded-xl border border-blue-200 bg-blue-50 px-3.5 py-3 text-sm text-blue-900 dark:border-blue-500/30 dark:bg-blue-500/10 dark:text-blue-200">
                {tab === 'adjust'
                  ? 'Ajuste: escriba cuánto se suma (positivo) o se resta (negativo). Use "Inventario inicial" para cargar las existencias al empezar.'
                  : 'Conteo físico: escriba la cantidad que contó. El sistema registra la diferencia contra lo que tenía.'}
              </div>
              <div className="flex flex-wrap gap-3">
                {tab === 'adjust' && (
                  <select value={reason} onChange={e => setReason(e.target.value)} className={`${inputCls} max-w-xs`}>
                    <option value="">Motivo del ajuste…</option>
                    {reasons.map(r => <option key={r} value={r}>{r}</option>)}
                  </select>
                )}
                <input value={notes} onChange={e => setNotes(e.target.value)} placeholder="Observación (opcional)" className={`${inputCls} max-w-md`} />
              </div>
              <form onSubmit={e => { e.preventDefault(); addToDoc(); }} className="flex gap-2">
                <input value={scan} onChange={e => setScan(e.target.value)} placeholder="Escanee o escriba el producto y pulse Enter" className={inputCls} autoFocus />
                <button type="submit" className={btnSecondary}>Agregar</button>
              </form>
              <table className="w-full text-sm">
                <thead className="bg-slate-50 text-left text-[13px] font-medium text-slate-600 dark:bg-slate-800/60 dark:text-slate-400">
                  <tr><th className="px-4 py-3">Producto</th><th className="px-4 py-3 text-right">En sistema</th><th className="px-4 py-3 text-right">{tab === 'adjust' ? 'Cantidad (+/−)' : 'Contado'}</th>{tab === 'count' && <th className="px-4 py-3 text-right">Diferencia</th>}<th className="px-2 py-3" /></tr>
                </thead>
                <tbody>
                  {docLines.map(l => {
                    const v = Number(l.value.replace(',', '.'));
                    const diff = l.value.trim() && Number.isFinite(v) ? Math.round((v - l.system) * 1000) / 1000 : null;
                    return (
                      <tr key={l.productId} className="border-t border-slate-200 dark:border-slate-800">
                        <td className="px-4 py-3 font-semibold text-slate-900 dark:text-slate-100">{l.name}</td>
                        <td className="px-4 py-3 text-right tabular-nums text-slate-700 dark:text-slate-300">{qty(l.system)} {l.unit}</td>
                        <td className="px-4 py-3 text-right">
                          <input value={l.value} onChange={e => setDocLines(prev => prev.map(x => (x.productId === l.productId ? { ...x, value: e.target.value } : x)))} inputMode="decimal" className="h-10 w-28 rounded-xl border border-slate-300 bg-white px-2 text-right tabular-nums text-slate-900 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100" />
                        </td>
                        {tab === 'count' && (
                          <td className={`px-4 py-3 text-right font-semibold tabular-nums ${diff === null ? 'text-slate-400' : diff < 0 ? 'text-rose-700 dark:text-rose-300' : diff > 0 ? 'text-emerald-700 dark:text-emerald-300' : 'text-slate-700 dark:text-slate-300'}`}>
                            {diff === null ? '—' : `${diff > 0 ? '+' : ''}${qty(diff)}`}
                          </td>
                        )}
                        <td className="px-2 py-3"><button type="button" onClick={() => setDocLines(prev => prev.filter(x => x.productId !== l.productId))} className="flex h-10 w-10 items-center justify-center rounded-xl text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-500/10" aria-label="Quitar"><Trash2 className="h-4 w-4" /></button></td>
                      </tr>
                    );
                  })}
                  {docLines.length === 0 && <tr><td colSpan={5} className="px-4 py-8 text-center text-slate-500">Agregue productos escaneando o buscando por nombre.</td></tr>}
                </tbody>
              </table>
              <div className="flex justify-end gap-3">
                <button type="button" className={btnSecondary} onClick={() => setTab('stock')}>Cancelar</button>
                <button type="button" className={btnPrimary} disabled={busy || !docLines.length} onClick={submitDoc}>{busy ? 'Guardando…' : tab === 'adjust' ? 'Registrar ajuste' : 'Registrar conteo'}</button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
