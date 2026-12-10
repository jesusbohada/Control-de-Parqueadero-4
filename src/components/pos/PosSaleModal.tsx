import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ShoppingCart, ListChecks, Search, X, Minus, Plus, Trash2, Printer, CheckCircle2, AlertTriangle, Banknote, CreditCard, Smartphone, Landmark, QrCode } from 'lucide-react';
import type { PosProduct, PosTax } from '../../services/pos/catalog';
import { computeSale, checkPayments, SaleLineInput } from '../../services/pos/totals';
import { ShiftSalesPanel, PosSaleVoidResult } from './ShiftSalesPanel';

export interface PosSaleResult {
  id: string;
  saleNumber: number;
  createdAt: string;
  operator: string;
  total: number;
  baseTotal: number;
  taxTotal: number;
  discountTotal: number;
  paidTotal: number;
  change: number;
  taxes: { rate: number; kind: string; base: number; tax: number }[];
  items: { sku: string; name: string; quantity: number; unitPrice: number; discount: number; total: number; taxRate: number }[];
  payments: { method: string; amount: number; reference: string }[];
}

interface Props {
  isOpen: boolean;
  onClose: () => void;
  shiftId: string | null;          // null = no hay turno abierto
  terminalId?: string;
  canDiscount: boolean;
  business: { name: string; nit: string; address?: string; phone?: string };
  onSaleRegistered: (sale: PosSaleResult) => void;
  canVoid: boolean;
  onSaleVoided: (result: PosSaleVoidResult) => void;
}

interface CartLine { product: PosProduct; quantity: number; discountPct: number }
interface PayLine { method: string; amount: number; reference: string }

const METHODS: { id: string; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'cash', label: 'Efectivo', icon: Banknote },
  { id: 'card', label: 'Tarjeta', icon: CreditCard },
  { id: 'nequi', label: 'Nequi', icon: Smartphone },
  { id: 'daviplata', label: 'Daviplata', icon: Smartphone },
  { id: 'transfer', label: 'Transferencia', icon: Landmark },
  { id: 'qr', label: 'QR', icon: QrCode },
];
const METHOD_LABEL: Record<string, string> = Object.fromEntries(METHODS.map(m => [m.id, m.label]));

const money = (n: number) => `$ ${Math.round(n).toLocaleString('es-CO')}`;
const cents = (n: number) => Math.round(n * 100);

async function api<T = any>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, { ...init, headers: { 'Content-Type': 'application/json', ...(init?.headers || {}) } });
  const data = await res.json().catch(() => ({ success: false, error: `Error ${res.status}` }));
  if (!res.ok || data.success === false) throw Object.assign(new Error(data.error || `Error ${res.status}`), { status: res.status, data });
  return data;
}

const inputCls = 'min-h-[48px] w-full rounded-xl border border-slate-300 bg-white px-3.5 text-base text-slate-900 focus:outline-none focus:ring-4 focus:ring-blue-500/25 focus:border-blue-600 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100';
const btnSecondary = 'inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800';
const btnPay = 'inline-flex min-h-[56px] w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-b from-emerald-600 to-emerald-700 text-base font-bold text-white shadow-[0_14px_28px_-14px_rgba(5,150,105,.9)] hover:-translate-y-0.5 disabled:opacity-50 disabled:hover:translate-y-0';

export function PosSaleModal({ isOpen, onClose, shiftId, terminalId, canDiscount, business, onSaleRegistered, canVoid, onSaleVoided }: Props) {
  const [showShiftSales, setShowShiftSales] = useState(false);
  const [taxes, setTaxes] = useState<PosTax[]>([]);
  const [cart, setCart] = useState<CartLine[]>([]);
  const [scan, setScan] = useState('');
  const [results, setResults] = useState<PosProduct[]>([]);
  const [globalDiscount, setGlobalDiscount] = useState(0);
  const [stage, setStage] = useState<'cart' | 'pay' | 'done'>('cart');
  const [payments, setPayments] = useState<PayLine[]>([]);
  const [method, setMethod] = useState('cash');
  const [amount, setAmount] = useState('');
  const [reference, setReference] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [sale, setSale] = useState<PosSaleResult | null>(null);
  const [stockAlerts, setStockAlerts] = useState<{ name: string; balance: number }[]>([]);
  const scanRef = useRef<HTMLInputElement>(null);
  const amountRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    api<{ taxes: PosTax[] }>('/api/pos/taxes').then(r => setTaxes(r.taxes)).catch(e => setError(e.message));
  }, [isOpen]);

  useEffect(() => {
    if (isOpen && stage === 'cart') setTimeout(() => scanRef.current?.focus(), 50);
    if (isOpen && stage === 'pay') setTimeout(() => amountRef.current?.focus(), 50);
  }, [isOpen, stage]);

  const taxById = useMemo(() => new Map(taxes.map(t => [t.id, t])), [taxes]);

  const totals = useMemo(() => computeSale(cart.map<SaleLineInput>(l => {
    const t = l.product.taxId ? taxById.get(l.product.taxId) : undefined;
    return {
      productId: l.product.id, sku: l.product.sku, name: l.product.name, quantity: l.quantity,
      unitPriceCents: cents(l.product.salePrice), taxId: l.product.taxId || null, taxRate: t?.rate || 0, taxKind: t?.kind, discountPct: l.discountPct,
    };
  }), globalDiscount), [cart, taxById, globalDiscount]);

  const total = totals.totalCents / 100;
  const paid = payments.reduce((a, p) => a + p.amount, 0);
  const remaining = Math.max(0, total - paid);
  const payCheck = checkPayments(totals.totalCents, payments.map(p => ({ method: p.method, amountCents: cents(p.amount) })));

  // Atajos: F12 cobrar, Esc volver/cerrar.
  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (showShiftSales) { if (e.key === 'Escape') { e.preventDefault(); setShowShiftSales(false); } return; }
      if (e.key === 'F12') { e.preventDefault(); if (stage === 'cart' && cart.length) goPay(); else if (stage === 'pay' && payCheck.ok) confirm(); }
      if (e.key === 'Escape') { e.preventDefault(); if (stage === 'pay') setStage('cart'); else if (stage === 'cart' && !cart.length) onClose(); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  if (!isOpen) return null;

  const addProduct = (p: PosProduct, qty = 1) => {
    setCart(prev => {
      const i = prev.findIndex(l => l.product.id === p.id);
      if (i >= 0) {
        const next = [...prev];
        next[i] = { ...next[i], quantity: Math.round((next[i].quantity + qty) * 1000) / 1000 };
        return next;
      }
      return [...prev, { product: p, quantity: qty, discountPct: 0 }];
    });
    setScan('');
    setResults([]);
    setError('');
    scanRef.current?.focus();
  };

  const onScanSubmit = async () => {
    const code = scan.trim();
    if (!code) return;
    // "3*7701234" agrega 3 unidades.
    const m = code.match(/^(\d+(?:[.,]\d+)?)\*(.+)$/);
    const qty = m ? Number(m[1].replace(',', '.')) : 1;
    const term = m ? m[2] : code;
    setError('');
    try {
      const r = await api<{ product: PosProduct; packFactor: number }>(`/api/pos/products/by-barcode/${encodeURIComponent(term)}`);
      addProduct(r.product, qty * (r.packFactor || 1));
    } catch (e: any) {
      if (e.status !== 404) { setError(e.message); return; }
      try {
        const s = await api<{ products: PosProduct[] }>(`/api/pos/products?q=${encodeURIComponent(term)}&limit=20`);
        if (s.products.length === 1) addProduct(s.products[0], qty);
        else if (s.products.length) setResults(s.products);
        else setError(`No se encontró "${term}".`);
      } catch (e2: any) {
        setError(e2.message);
      }
    }
  };

  const setQty = (id: string, q: number) => setCart(prev => prev.map(l => (l.product.id === id ? { ...l, quantity: Math.max(0.001, Math.round(q * 1000) / 1000) } : l)));
  const setLineDiscount = (id: string, d: number) => setCart(prev => prev.map(l => (l.product.id === id ? { ...l, discountPct: Math.min(100, Math.max(0, d || 0)) } : l)));

  const goPay = () => {
    if (!shiftId) { setError('No hay un turno de caja abierto. Abra el turno antes de vender.'); return; }
    setPayments([]);
    setMethod('cash');
    setAmount(String(total));
    setReference('');
    setError('');
    setStage('pay');
  };

  const addPayment = (value?: number) => {
    const v = value ?? Number(amount.replace(/\./g, '').replace(',', '.'));
    if (!Number.isFinite(v) || v <= 0) { setError('Monto inválido.'); return; }
    if (method !== 'cash' && v > remaining) { setError('Con este medio de pago el monto no puede superar lo que falta.'); return; }
    setPayments(prev => [...prev, { method, amount: v, reference: reference.trim() }]);
    setError('');
    setReference('');
    setAmount(String(Math.max(0, remaining - v)));
  };

  const confirm = async () => {
    if (!payCheck.ok || busy) return;
    setBusy(true);
    setError('');
    try {
      const r = await api<{ sale: PosSaleResult; stockAlerts?: { name: string; balance: number }[] }>('/api/pos/sales', {
        method: 'POST',
        body: JSON.stringify({
          shiftId, terminalId, globalDiscountPct: globalDiscount, expectedTotal: total,
          items: cart.map(l => ({ productId: l.product.id, quantity: l.quantity, discountPct: l.discountPct })),
          payments,
        }),
      });
      setSale(r.sale);
      setStockAlerts(r.stockAlerts || []);
      setStage('done');
      onSaleRegistered(r.sale);
    } catch (e: any) {
      setError(e.message);
      if (e.data?.code === 'TOTAL_CHANGED') setStage('cart');
    } finally {
      setBusy(false);
    }
  };

  const newSale = () => {
    setCart([]); setPayments([]); setGlobalDiscount(0); setSale(null); setError(''); setStage('cart');
  };

  const quickCash = [total, ...[2000, 5000, 10000, 20000, 50000, 100000].filter(b => b > remaining)].slice(0, 5);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-2 backdrop-blur-sm md:p-5" role="dialog" aria-modal="true" aria-label="Venta de productos">
      <div className="wz-surface relative flex h-full max-h-[900px] w-full max-w-7xl flex-col overflow-hidden rounded-[22px] border border-slate-900/[0.06] bg-white shadow-[0_24px_48px_-28px_rgba(15,23,42,.35)] dark:border-white/[0.07] dark:bg-slate-900">
        <div className="flex items-center gap-3 border-b border-slate-200/70 px-5 pb-4 pt-5 dark:border-slate-800">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-slate-800 to-slate-950 text-white dark:from-slate-700 dark:to-slate-800">
            <ShoppingCart className="h-5 w-5" />
          </div>
          <div className="min-w-0 flex-1">
            <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">Vender productos</h2>
            <p className="text-[13px] text-slate-600 dark:text-slate-400">
              {shiftId ? 'Las ventas suman al turno de caja abierto' : 'Sin turno abierto: no se puede cobrar'} · F12 cobrar · Esc volver
            </p>
          </div>
          {shiftId && (
            <button type="button" onClick={() => setShowShiftSales(true)} className={btnSecondary}>
              <ListChecks className="h-4 w-4" /> Ventas del turno
            </button>
          )}
          <button type="button" onClick={onClose} className="flex h-11 w-11 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800" aria-label="Cerrar">
            <X className="h-5 w-5" />
          </button>
        </div>
        {showShiftSales && shiftId && (
          <ShiftSalesPanel shiftId={shiftId} canVoid={canVoid} onClose={() => setShowShiftSales(false)} onSaleVoided={onSaleVoided} />
        )}

        {error && (
          <div className="mx-5 mt-4 flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-3 text-sm text-rose-900 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-200">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /> {error}
          </div>
        )}

        {stage === 'done' && sale ? (
          <div className="flex min-h-0 flex-1 flex-col items-center gap-4 overflow-auto p-6">
            <div className="flex items-center gap-2 text-emerald-700 dark:text-emerald-300">
              <CheckCircle2 className="h-6 w-6" />
              <span className="font-display text-xl font-bold">Venta #{sale.saleNumber} registrada</span>
            </div>
            {stockAlerts.length > 0 && (
              <div className="flex max-w-lg items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-3 text-sm text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>Reponer: {stockAlerts.map(a => `${a.name} (quedan ${a.balance.toLocaleString('es-CO')})`).join(', ')}.</span>
              </div>
            )}
            {sale.change > 0 && (
              <div className="rounded-2xl border border-amber-200 bg-amber-50 px-6 py-3 text-center dark:border-amber-500/30 dark:bg-amber-500/10">
                <div className="text-[13px] font-medium text-amber-900 dark:text-amber-200">Vueltas</div>
                <div className="font-display text-4xl font-bold tabular-nums text-amber-900 dark:text-amber-100">{money(sale.change)}</div>
              </div>
            )}
            {/* Tiquete imprimible (papel térmico) */}
            <div className="printable-receipt w-[300px] bg-white p-3 font-mono text-[12px] leading-tight text-black">
              <div className="text-center font-bold">{business.name}</div>
              <div className="text-center">NIT {business.nit}</div>
              {business.address && <div className="text-center">{business.address}</div>}
              <div className="my-1 border-t border-dashed border-black" />
              <div>Venta No. {sale.saleNumber}</div>
              <div>{new Date(sale.createdAt).toLocaleString('es-CO')}</div>
              <div>Cajero: {sale.operator}</div>
              <div className="my-1 border-t border-dashed border-black" />
              {sale.items.map((i, k) => (
                <div key={k}>
                  <div>{i.name}</div>
                  <div className="flex justify-between"><span>{i.quantity} x {money(i.unitPrice)}{i.discount ? ` -${money(i.discount)}` : ''}</span><span>{money(i.total)}</span></div>
                </div>
              ))}
              <div className="my-1 border-t border-dashed border-black" />
              {sale.taxes.map((t, k) => (
                <div key={k} className="flex justify-between"><span>{t.kind} {t.rate}% base {money(t.base)}</span><span>{money(t.tax)}</span></div>
              ))}
              {sale.discountTotal > 0 && <div className="flex justify-between"><span>Descuentos</span><span>-{money(sale.discountTotal)}</span></div>}
              <div className="flex justify-between font-bold"><span>TOTAL</span><span>{money(sale.total)}</span></div>
              {sale.payments.map((p, k) => (
                <div key={k} className="flex justify-between"><span>{METHOD_LABEL[p.method] || p.method}{p.reference ? ` ${p.reference}` : ''}</span><span>{money(p.amount)}</span></div>
              ))}
              {sale.change > 0 && <div className="flex justify-between"><span>Cambio</span><span>{money(sale.change)}</span></div>}
              <div className="my-1 border-t border-dashed border-black" />
              <div className="text-center">TIQUETE INTERNO - NO VÁLIDO COMO FACTURA</div>
            </div>
            <div className="flex gap-3">
              <button type="button" className={btnSecondary} onClick={() => window.print()}><Printer className="h-4 w-4" /> Imprimir</button>
              <button type="button" className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-gradient-to-b from-blue-600 to-blue-700 px-5 text-sm font-bold text-white dark:from-blue-500 dark:to-blue-600" onClick={newSale} autoFocus>
                Nueva venta
              </button>
            </div>
          </div>
        ) : (
          <div className="grid min-h-0 flex-1 grid-cols-1 gap-4 p-5 lg:grid-cols-[1fr_380px]">
            {/* Carrito */}
            <div className="flex min-h-0 flex-col gap-3">
              <form onSubmit={e => { e.preventDefault(); onScanSubmit(); }} className="relative">
                <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  ref={scanRef}
                  value={scan}
                  onChange={e => setScan(e.target.value)}
                  disabled={stage !== 'cart'}
                  placeholder="Escanee el código o escriba el nombre y pulse Enter (3*código = 3 unidades)"
                  className={`${inputCls} pl-10`}
                />
              </form>
              {results.length > 0 && (
                <div className="max-h-56 overflow-auto rounded-xl border border-slate-200 dark:border-slate-700">
                  {results.map(p => (
                    <button key={p.id} type="button" onClick={() => addProduct(p)} className="flex min-h-[44px] w-full items-center justify-between border-t border-slate-200 px-4 py-2 text-left first:border-t-0 hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-800/50">
                      <span className="text-slate-900 dark:text-slate-100">{p.name} <span className="font-mono text-xs text-slate-500">{p.sku}</span></span>
                      <span className="font-semibold tabular-nums text-slate-900 dark:text-slate-100">{money(p.salePrice)}</span>
                    </button>
                  ))}
                </div>
              )}
              <div className="min-h-0 flex-1 overflow-auto rounded-2xl border border-slate-200 dark:border-slate-700">
                {cart.length === 0 ? (
                  <div className="flex h-full min-h-[200px] items-center justify-center p-6 text-center text-slate-500">Escanee un producto para empezar la venta.</div>
                ) : (
                  <table className="w-full text-sm">
                    <thead className="sticky top-0 bg-slate-50 text-left text-[13px] font-medium text-slate-600 dark:bg-slate-800/60 dark:text-slate-400">
                      <tr>
                        <th className="px-4 py-3">Producto</th>
                        <th className="px-4 py-3 text-center">Cantidad</th>
                        {canDiscount && <th className="px-4 py-3 text-center">Desc. %</th>}
                        <th className="px-4 py-3 text-right">Total</th>
                        <th className="px-2 py-3" />
                      </tr>
                    </thead>
                    <tbody>
                      {cart.map(l => {
                        const line = totals.lines.find(x => x.productId === l.product.id);
                        return (
                          <tr key={l.product.id} className="border-t border-slate-200 dark:border-slate-800">
                            <td className="px-4 py-3">
                              <div className="font-semibold text-slate-900 dark:text-slate-100">{l.product.name}</div>
                              <div className="text-xs tabular-nums text-slate-500">{money(l.product.salePrice)} c/u</div>
                            </td>
                            <td className="px-4 py-3">
                              <div className="flex items-center justify-center gap-1">
                                <button type="button" disabled={stage !== 'cart'} onClick={() => setQty(l.product.id, l.quantity - 1)} className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-300 dark:border-slate-600" aria-label="Menos"><Minus className="h-4 w-4" /></button>
                                <input
                                  value={l.quantity}
                                  disabled={stage !== 'cart'}
                                  onChange={e => setQty(l.product.id, Number(e.target.value.replace(',', '.')) || 0.001)}
                                  inputMode="decimal"
                                  className="h-10 w-16 rounded-xl border border-slate-300 bg-white text-center tabular-nums text-slate-900 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100"
                                />
                                <button type="button" disabled={stage !== 'cart'} onClick={() => setQty(l.product.id, l.quantity + 1)} className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-300 dark:border-slate-600" aria-label="Más"><Plus className="h-4 w-4" /></button>
                              </div>
                            </td>
                            {canDiscount && (
                              <td className="px-4 py-3 text-center">
                                <input value={l.discountPct || ''} disabled={stage !== 'cart'} onChange={e => setLineDiscount(l.product.id, Number(e.target.value))} inputMode="decimal" className="h-10 w-16 rounded-xl border border-slate-300 bg-white text-center tabular-nums text-slate-900 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100" />
                              </td>
                            )}
                            <td className="px-4 py-3 text-right font-semibold tabular-nums text-slate-900 dark:text-slate-100">{money((line?.totalCents || 0) / 100)}</td>
                            <td className="px-2 py-3">
                              <button type="button" disabled={stage !== 'cart'} onClick={() => setCart(prev => prev.filter(x => x.product.id !== l.product.id))} className="flex h-10 w-10 items-center justify-center rounded-xl text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-500/10" aria-label="Quitar"><Trash2 className="h-4 w-4" /></button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                )}
              </div>
            </div>

            {/* Totales y cobro */}
            <div className="flex min-h-0 flex-col gap-3 overflow-auto">
              <div className="rounded-2xl border border-slate-200 p-4 dark:border-slate-700">
                <div className="flex justify-between text-sm text-slate-600 dark:text-slate-400"><span>Subtotal (base)</span><span className="tabular-nums">{money(totals.baseCents / 100)}</span></div>
                {totals.taxes.filter(t => t.taxCents > 0).map(t => (
                  <div key={`${t.taxId}-${t.rate}`} className="flex justify-between text-sm text-slate-600 dark:text-slate-400"><span>{t.kind} {t.rate} %</span><span className="tabular-nums">{money(t.taxCents / 100)}</span></div>
                ))}
                {totals.discountCents > 0 && <div className="flex justify-between text-sm text-emerald-700 dark:text-emerald-300"><span>Descuentos</span><span className="tabular-nums">-{money(totals.discountCents / 100)}</span></div>}
                <div className="mt-2 flex items-end justify-between border-t border-slate-200 pt-2 dark:border-slate-700">
                  <span className="text-sm font-semibold text-slate-700 dark:text-slate-300">TOTAL</span>
                  <span className="font-display text-4xl font-bold tabular-nums text-slate-900 dark:text-white">{money(total)}</span>
                </div>
                {canDiscount && stage === 'cart' && (
                  <label className="mt-3 flex items-center justify-between gap-3 text-sm text-slate-700 dark:text-slate-300">
                    Descuento general %
                    <input value={globalDiscount || ''} onChange={e => setGlobalDiscount(Math.min(100, Math.max(0, Number(e.target.value) || 0)))} inputMode="decimal" className="h-10 w-20 rounded-xl border border-slate-300 bg-white text-center tabular-nums text-slate-900 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100" />
                  </label>
                )}
              </div>

              {stage === 'cart' ? (
                <>
                  <button type="button" className={btnPay} disabled={!cart.length || !shiftId} onClick={goPay}>Cobrar (F12)</button>
                  {cart.length > 0 && <button type="button" className={btnSecondary} onClick={() => { setCart([]); setGlobalDiscount(0); }}>Vaciar venta</button>}
                </>
              ) : (
                <div className="flex flex-col gap-3 rounded-2xl border border-emerald-200 bg-emerald-50/40 p-4 dark:border-emerald-500/30 dark:bg-emerald-500/5">
                  <div className="grid grid-cols-3 gap-2">
                    {METHODS.map(m => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => { setMethod(m.id); if (m.id !== 'cash') setAmount(String(remaining)); }}
                        className={`flex min-h-[52px] flex-col items-center justify-center gap-0.5 rounded-2xl px-2 text-xs font-semibold transition focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-blue-500/30 ${method === m.id ? 'border-2 border-blue-700 bg-gradient-to-b from-blue-50 to-blue-100 text-blue-900 dark:border-blue-400 dark:from-blue-500/20 dark:to-blue-500/10 dark:text-blue-100' : 'wz-tile border border-slate-200 bg-white text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'}`}
                      >
                        <m.icon className="h-4 w-4" /> {m.label}
                      </button>
                    ))}
                  </div>
                  <form onSubmit={e => { e.preventDefault(); addPayment(); }} className="flex gap-2">
                    <input ref={amountRef} value={amount} onChange={e => setAmount(e.target.value)} inputMode="decimal" className={`${inputCls} tabular-nums`} aria-label="Monto" />
                    <button type="submit" className={btnSecondary} disabled={remaining <= 0}>Agregar</button>
                  </form>
                  {method !== 'cash' && (
                    <input value={reference} onChange={e => setReference(e.target.value)} placeholder="Referencia / voucher (opcional)" className={inputCls} />
                  )}
                  {method === 'cash' && remaining > 0 && (
                    <div className="flex flex-wrap gap-2">
                      {quickCash.map(v => (
                        <button key={v} type="button" onClick={() => addPayment(v)} className="min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 text-sm font-semibold tabular-nums text-slate-800 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-100">{money(v)}</button>
                      ))}
                    </div>
                  )}
                  {payments.length > 0 && (
                    <div className="rounded-xl border border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-900">
                      {payments.map((p, i) => (
                        <div key={i} className="flex items-center justify-between border-t border-slate-200 px-3 py-2 text-sm first:border-t-0 dark:border-slate-800">
                          <span className="text-slate-700 dark:text-slate-300">{METHOD_LABEL[p.method]}{p.reference ? ` · ${p.reference}` : ''}</span>
                          <span className="flex items-center gap-2 tabular-nums text-slate-900 dark:text-slate-100">{money(p.amount)}
                            <button type="button" onClick={() => setPayments(prev => prev.filter((_, k) => k !== i))} className="text-rose-600" aria-label="Quitar pago"><X className="h-4 w-4" /></button>
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                  <div className="flex justify-between text-sm font-semibold text-slate-700 dark:text-slate-300">
                    <span>{remaining > 0 ? 'Falta' : 'Vueltas'}</span>
                    <span className="font-display text-2xl tabular-nums text-slate-900 dark:text-white">{money(remaining > 0 ? remaining : paid - total)}</span>
                  </div>
                  <button type="button" className={btnPay} disabled={!payCheck.ok || busy} onClick={confirm}>{busy ? 'Registrando…' : 'Confirmar venta (F12)'}</button>
                  <button type="button" className={btnSecondary} onClick={() => setStage('cart')}>Volver al carrito</button>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
