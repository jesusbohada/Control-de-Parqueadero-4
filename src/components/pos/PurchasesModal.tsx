import React, { useCallback, useEffect, useState } from 'react';
import { Truck, X, AlertTriangle, CheckCircle2, Plus, Trash2 } from 'lucide-react';
import type { PosProduct } from '../../services/pos/catalog';
import { computePurchase } from '../../services/pos/costing';

interface PaidPurchase { purchaseNumber: number; supplierName: string; supplierInvoice?: string; total: number }
interface Props {
  isOpen: boolean;
  onClose: () => void;
  shiftId: string | null;                                // null = sin turno abierto: no se puede pagar desde caja
  onPaidFromShift: (purchase: PaidPurchase) => void;    // registra el egreso en el turno
}
interface Supplier { id: string; nit: string; name: string; phone: string }
interface Purchase { id: string; purchaseNumber: number; supplierName: string; supplierInvoice: string; total: number; lineCount: number; createdAt: string; operator: string }
interface Line { productId: string; name: string; quantity: string; unitCost: string; taxRate: number }

const money = (n: number) => `$ ${Math.round(n).toLocaleString('es-CO')}`;
const num = (s: string) => Number(String(s).replace(/\./g, '').replace(',', '.'));

async function api<T = any>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, { ...init, headers: { 'Content-Type': 'application/json', ...(init?.headers || {}) } });
  const data = await res.json().catch(() => ({ success: false, error: `Error ${res.status}` }));
  if (!res.ok || data.success === false) throw Object.assign(new Error(data.error || `Error ${res.status}`), { status: res.status });
  return data;
}

const inputCls = 'min-h-[48px] w-full rounded-xl border border-slate-300 bg-white px-3.5 text-base text-slate-900 focus:outline-none focus:ring-4 focus:ring-blue-500/25 focus:border-blue-600 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100';
const smallInput = 'h-10 w-28 rounded-xl border border-slate-300 bg-white px-2 text-right tabular-nums text-slate-900 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100';
const btnSecondary = 'inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800';
const btnPrimary = 'inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-gradient-to-b from-blue-600 to-blue-700 px-5 text-sm font-bold text-white disabled:opacity-50 dark:from-blue-500 dark:to-blue-600';
const tabCls = (on: boolean) => `inline-flex min-h-[44px] items-center rounded-lg px-4 text-sm font-semibold ${on ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900' : 'text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'}`;

export function PurchasesModal({ isOpen, onClose, shiftId, onPaidFromShift }: Props) {
  const [tab, setTab] = useState<'list' | 'new' | 'suppliers'>('list');
  const [purchases, setPurchases] = useState<Purchase[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [supplierId, setSupplierId] = useState('');
  const [invoice, setInvoice] = useState('');
  const [lines, setLines] = useState<Line[]>([]);
  const [scan, setScan] = useState('');
  const [busy, setBusy] = useState(false);
  const [payFromShift, setPayFromShift] = useState(false);
  const [sup, setSup] = useState({ name: '', nit: '', phone: '' });

  const load = useCallback(async () => {
    try {
      const [p, s] = await Promise.all([api<{ purchases: Purchase[] }>('/api/pos/purchases'), api<{ suppliers: Supplier[] }>('/api/pos/suppliers')]);
      setPurchases(p.purchases);
      setSuppliers(s.suppliers);
    } catch (e: any) { setError(e.message); }
  }, []);
  useEffect(() => { if (isOpen) load(); }, [isOpen, load]);
  if (!isOpen) return null;

  const totals = computePurchase(lines.map(l => ({ productId: l.productId, quantity: num(l.quantity) || 0, unitCost: num(l.unitCost) || 0, taxRate: l.taxRate })));

  const addLine = async () => {
    const term = scan.trim();
    if (!term) return;
    setError('');
    let p: PosProduct | null = null;
    try { p = (await api<{ product: PosProduct }>(`/api/pos/products/by-barcode/${encodeURIComponent(term)}`)).product; } catch (e: any) {
      if (e.status !== 404) { setError(e.message); return; }
      p = (await api<{ products: PosProduct[] }>(`/api/pos/products?q=${encodeURIComponent(term)}&limit=5`).catch(() => ({ products: [] }))).products[0] || null;
    }
    if (!p) { setError(`No se encontró "${term}".`); return; }
    if (p.productType !== 'stock') { setError(`${p.name} no maneja inventario.`); return; }
    if (lines.some(l => l.productId === p!.id)) { setError(`${p.name} ya está en la compra.`); return; }
    const taxes = await api<{ taxes: { id: string; rate: number }[] }>('/api/pos/taxes').catch(() => ({ taxes: [] as { id: string; rate: number }[] }));
    setLines(prev => [...prev, { productId: p!.id, name: p!.name, quantity: '', unitCost: String(p!.averageCost || ''), taxRate: taxes.taxes.find(t => t.id === p!.taxId)?.rate || 0 }]);
    setScan('');
  };

  const save = async () => {
    if (!supplierId) { setError('Elija el proveedor.'); return; }
    if (lines.some(l => !(num(l.quantity) > 0) || !(num(l.unitCost) >= 0) || l.unitCost.trim() === '')) { setError('Complete cantidad y costo de todas las líneas.'); return; }
    setBusy(true); setError('');
    try {
      const paying = payFromShift && Boolean(shiftId);
      const r = await api<{ purchase: PaidPurchase }>('/api/pos/purchases', {
        method: 'POST',
        body: JSON.stringify({ supplierId, supplierInvoice: invoice, payFromShiftId: paying ? shiftId : undefined, lines: lines.map(l => ({ productId: l.productId, quantity: num(l.quantity), unitCost: num(l.unitCost), taxRate: l.taxRate })) }),
      });
      if (paying) onPaidFromShift(r.purchase);
      setNotice(`Compra #${r.purchase.purchaseNumber} recibida por ${money(r.purchase.total)}. Existencias y costos actualizados.${paying ? ' Pago registrado como egreso del turno.' : ''}`);
      setLines([]); setInvoice(''); setPayFromShift(false); setTab('list');
      await load();
    } catch (e: any) { setError(e.message); } finally { setBusy(false); }
  };

  const saveSupplier = async () => {
    try {
      const r = await api<{ supplier: Supplier }>('/api/pos/suppliers', { method: 'POST', body: JSON.stringify(sup) });
      setSuppliers(prev => [...prev, r.supplier].sort((a, b) => a.name.localeCompare(b.name)));
      setSup({ name: '', nit: '', phone: '' });
      setNotice(`Proveedor ${r.supplier.name} guardado.`);
    } catch (e: any) { setError(e.message); }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-2 backdrop-blur-sm md:p-5" role="dialog" aria-modal="true" aria-label="Compras">
      <div className="wz-surface flex h-full max-h-[900px] w-full max-w-6xl flex-col overflow-hidden rounded-[22px] border border-slate-900/[0.06] bg-white dark:border-white/[0.07] dark:bg-slate-900">
        <div className="flex items-center gap-3 border-b border-slate-200/70 px-5 pb-4 pt-5 dark:border-slate-800">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-slate-800 to-slate-950 text-white dark:from-slate-700 dark:to-slate-800"><Truck className="h-5 w-5" /></div>
          <div className="min-w-0 flex-1">
            <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">Compras y proveedores</h2>
            <p className="text-[13px] text-slate-600 dark:text-slate-400">Recibir mercancía suma existencias y recalcula el costo promedio</p>
          </div>
          <button type="button" onClick={onClose} className="flex h-11 w-11 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800" aria-label="Cerrar"><X className="h-5 w-5" /></button>
        </div>
        <div className="px-5 py-4">
          <div className="inline-flex rounded-xl border border-slate-200 bg-white p-1 dark:border-slate-700 dark:bg-slate-900">
            <button type="button" className={tabCls(tab === 'list')} onClick={() => setTab('list')}>Compras</button>
            <button type="button" className={tabCls(tab === 'new')} onClick={() => { setTab('new'); setNotice(''); }}>Recibir compra</button>
            <button type="button" className={tabCls(tab === 'suppliers')} onClick={() => setTab('suppliers')}>Proveedores</button>
          </div>
        </div>
        {(error || notice) && (
          <div className="px-5 pb-3">
            {error && <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-3 text-sm text-rose-900 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-200"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /> {error}</div>}
            {notice && <div className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-3 text-sm text-emerald-900 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-200"><CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" /> {notice}</div>}
          </div>
        )}
        <div className="min-h-0 flex-1 overflow-auto px-5 pb-5">
          {tab === 'list' && (
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-left text-[13px] font-medium text-slate-600 dark:bg-slate-800/60 dark:text-slate-400">
                <tr><th className="px-4 py-3">#</th><th className="px-4 py-3">Fecha</th><th className="px-4 py-3">Proveedor</th><th className="px-4 py-3">Factura</th><th className="px-4 py-3 text-right">Líneas</th><th className="px-4 py-3 text-right">Total</th></tr>
              </thead>
              <tbody>
                {purchases.map(p => (
                  <tr key={p.id} className="border-t border-slate-200 dark:border-slate-800">
                    <td className="px-4 py-3 font-mono text-slate-800 dark:text-slate-200">{p.purchaseNumber}</td>
                    <td className="px-4 py-3 text-slate-700 dark:text-slate-300">{new Date(p.createdAt).toLocaleString('es-CO')}</td>
                    <td className="px-4 py-3 text-slate-900 dark:text-slate-100">{p.supplierName}</td>
                    <td className="px-4 py-3 font-mono text-slate-700 dark:text-slate-300">{p.supplierInvoice || '—'}</td>
                    <td className="px-4 py-3 text-right tabular-nums text-slate-700 dark:text-slate-300">{p.lineCount}</td>
                    <td className="px-4 py-3 text-right font-semibold tabular-nums text-slate-900 dark:text-slate-100">{money(p.total)}</td>
                  </tr>
                ))}
                {purchases.length === 0 && <tr><td colSpan={6} className="px-4 py-10 text-center text-slate-500">Aún no hay compras registradas.</td></tr>}
              </tbody>
            </table>
          )}
          {tab === 'new' && (
            <div className="flex flex-col gap-3">
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                <select value={supplierId} onChange={e => setSupplierId(e.target.value)} className={inputCls}>
                  <option value="">Proveedor…</option>
                  {suppliers.filter(s => s).map(s => <option key={s.id} value={s.id}>{s.name}{s.nit ? ` · ${s.nit}` : ''}</option>)}
                </select>
                <input value={invoice} onChange={e => setInvoice(e.target.value)} placeholder="N° de factura del proveedor" className={inputCls} />
              </div>
              <form onSubmit={e => { e.preventDefault(); addLine(); }} className="flex gap-2">
                <input value={scan} onChange={e => setScan(e.target.value)} placeholder="Escanee o escriba el producto y pulse Enter" className={inputCls} autoFocus />
                <button type="submit" className={btnSecondary}><Plus className="h-4 w-4" /> Agregar</button>
              </form>
              <table className="w-full text-sm">
                <thead className="bg-slate-50 text-left text-[13px] font-medium text-slate-600 dark:bg-slate-800/60 dark:text-slate-400">
                  <tr><th className="px-4 py-3">Producto</th><th className="px-4 py-3 text-right">Cantidad</th><th className="px-4 py-3 text-right">Costo unit. (sin IVA)</th><th className="px-4 py-3 text-right">IVA %</th><th className="px-4 py-3 text-right">Total</th><th className="px-2 py-3" /></tr>
                </thead>
                <tbody>
                  {lines.map((l, i) => (
                    <tr key={l.productId} className="border-t border-slate-200 dark:border-slate-800">
                      <td className="px-4 py-3 font-semibold text-slate-900 dark:text-slate-100">{l.name}</td>
                      <td className="px-4 py-3 text-right"><input value={l.quantity} inputMode="decimal" onChange={e => setLines(p => p.map(x => (x.productId === l.productId ? { ...x, quantity: e.target.value } : x)))} className={smallInput} /></td>
                      <td className="px-4 py-3 text-right"><input value={l.unitCost} inputMode="decimal" onChange={e => setLines(p => p.map(x => (x.productId === l.productId ? { ...x, unitCost: e.target.value } : x)))} className={smallInput} /></td>
                      <td className="px-4 py-3 text-right"><input value={l.taxRate} inputMode="decimal" onChange={e => setLines(p => p.map(x => (x.productId === l.productId ? { ...x, taxRate: Number(e.target.value) || 0 } : x)))} className="h-10 w-16 rounded-xl border border-slate-300 bg-white px-2 text-right tabular-nums text-slate-900 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100" /></td>
                      <td className="px-4 py-3 text-right tabular-nums text-slate-900 dark:text-slate-100">{money(totals.lines[i]?.total || 0)}</td>
                      <td className="px-2 py-3"><button type="button" onClick={() => setLines(p => p.filter(x => x.productId !== l.productId))} className="flex h-10 w-10 items-center justify-center rounded-xl text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-500/10" aria-label="Quitar"><Trash2 className="h-4 w-4" /></button></td>
                    </tr>
                  ))}
                  {lines.length === 0 && <tr><td colSpan={6} className="px-4 py-8 text-center text-slate-500">Agregue los productos de la factura.</td></tr>}
                </tbody>
              </table>
              <div className="flex flex-wrap items-center justify-end gap-6 text-sm text-slate-700 dark:text-slate-300">
                <span>Subtotal <b className="tabular-nums">{money(totals.subtotal)}</b></span>
                <span>IVA <b className="tabular-nums">{money(totals.tax)}</b></span>
                <span className="font-display text-2xl font-bold tabular-nums text-slate-900 dark:text-white">{money(totals.total)}</span>
                <label className={`flex min-h-[44px] items-center gap-2 ${shiftId ? 'cursor-pointer' : 'opacity-50'}`} title={shiftId ? '' : 'No hay un turno de caja abierto'}>
                  <input type="checkbox" className="h-5 w-5" checked={payFromShift && Boolean(shiftId)} disabled={!shiftId} onChange={e => setPayFromShift(e.target.checked)} />
                  <span>Pagar en efectivo desde la caja del turno</span>
                </label>
                <button type="button" className={btnPrimary} disabled={busy || !lines.length} onClick={save}>{busy ? 'Guardando…' : 'Recibir compra'}</button>
              </div>
            </div>
          )}
          {tab === 'suppliers' && (
            <div className="flex flex-col gap-3">
              <div className="grid grid-cols-1 gap-3 md:grid-cols-4">
                <input value={sup.name} onChange={e => setSup({ ...sup, name: e.target.value })} placeholder="Nombre / razón social *" className={`${inputCls} md:col-span-2`} />
                <input value={sup.nit} onChange={e => setSup({ ...sup, nit: e.target.value })} placeholder="NIT" className={inputCls} />
                <input value={sup.phone} onChange={e => setSup({ ...sup, phone: e.target.value })} placeholder="Teléfono" className={inputCls} />
              </div>
              <div><button type="button" className={btnPrimary} disabled={!sup.name.trim()} onClick={saveSupplier}><Plus className="h-4 w-4" /> Guardar proveedor</button></div>
              <table className="w-full text-sm">
                <thead className="bg-slate-50 text-left text-[13px] font-medium text-slate-600 dark:bg-slate-800/60 dark:text-slate-400"><tr><th className="px-4 py-3">Proveedor</th><th className="px-4 py-3">NIT</th><th className="px-4 py-3">Teléfono</th></tr></thead>
                <tbody>
                  {suppliers.map(s => (
                    <tr key={s.id} className="border-t border-slate-200 dark:border-slate-800"><td className="px-4 py-3 text-slate-900 dark:text-slate-100">{s.name}</td><td className="px-4 py-3 font-mono text-slate-700 dark:text-slate-300">{s.nit || '—'}</td><td className="px-4 py-3 text-slate-700 dark:text-slate-300">{s.phone || '—'}</td></tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
