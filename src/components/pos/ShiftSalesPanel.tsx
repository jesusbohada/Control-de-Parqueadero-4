import React, { useEffect, useState } from 'react';
import { X, Ban, AlertTriangle, RefreshCw } from 'lucide-react';

/** Resultado de anular una venta: lo que hay que revertir en el turno por medio de pago. */
export interface PosSaleVoidResult {
  saleId: string;
  saleNumber: number;
  reversed: Record<string, number>;
  voidReason: string;
  voidedBy: string;
  voidedAt: string;
}

interface ShiftSale {
  id: string;
  saleNumber: number;
  createdAt: string;
  operator: string;
  total: number;
  status: string;
  voidReason: string | null;
  items: { name: string; quantity: number }[];
}

interface Props {
  shiftId: string;
  canVoid: boolean;
  onClose: () => void;
  onSaleVoided: (result: PosSaleVoidResult) => void;
}

const money = (n: number) => `$ ${Math.round(n).toLocaleString('es-CO')}`;

async function api<T = any>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, { ...init, headers: { 'Content-Type': 'application/json', ...(init?.headers || {}) } });
  const data = await res.json().catch(() => ({ success: false, error: `Error ${res.status}` }));
  if (!res.ok || data.success === false) throw new Error(data.error || `Error ${res.status}`);
  return data;
}

/** Ventas de tienda del turno abierto, con anulación (permiso canVoidProductSales). */
export function ShiftSalesPanel({ shiftId, canVoid, onClose, onSaleVoided }: Props) {
  const [sales, setSales] = useState<ShiftSale[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [voidingId, setVoidingId] = useState<string | null>(null);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);

  const load = async () => {
    setLoading(true); setError('');
    try {
      const data = await api<{ sales: ShiftSale[] }>(`/api/pos/sales?shiftId=${encodeURIComponent(shiftId)}`);
      setSales(data.sales);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, [shiftId]);

  const confirmVoid = async (sale: ShiftSale) => {
    if (reason.trim().length < 5) { setError('Escriba el motivo de la anulación (mínimo 5 caracteres).'); return; }
    setBusy(true); setError('');
    try {
      const r = await api<PosSaleVoidResult>(`/api/pos/sales/${encodeURIComponent(sale.id)}/void`, {
        method: 'POST', body: JSON.stringify({ shiftId, reason }),
      });
      onSaleVoided(r);
      setVoidingId(null); setReason('');
      await load();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  const active = sales.filter(s => s.status !== 'voided');

  return (
    <div className="absolute inset-0 z-10 flex flex-col bg-white dark:bg-slate-900" role="region" aria-label="Ventas del turno">
      <div className="flex items-center gap-3 border-b border-slate-200/70 px-5 pb-4 pt-5 dark:border-slate-800">
        <div className="min-w-0 flex-1">
          <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white">Ventas del turno</h3>
          <p className="text-[13px] text-slate-600 dark:text-slate-400">
            {active.length} vigentes · {money(active.reduce((a, s) => a + s.total, 0))}
            {canVoid ? ' · Anular devuelve las existencias y deja el ingreso del turno en $0' : ' · No tiene permiso para anular ventas'}
          </p>
        </div>
        <button type="button" onClick={load} disabled={loading} className="flex h-11 w-11 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 disabled:opacity-50 dark:hover:bg-slate-800" aria-label="Actualizar">
          <RefreshCw className={`h-5 w-5 ${loading ? 'animate-spin' : ''}`} />
        </button>
        <button type="button" onClick={onClose} className="flex h-11 w-11 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800" aria-label="Volver a la venta">
          <X className="h-5 w-5" />
        </button>
      </div>

      {error && (
        <div className="mx-5 mt-4 flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-3 text-sm text-rose-900 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-200">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /> {error}
        </div>
      )}

      <div className="flex-1 overflow-y-auto px-5 py-4">
        {!loading && sales.length === 0 && (
          <p className="text-sm text-slate-600 dark:text-slate-400">Aún no hay ventas de tienda en este turno.</p>
        )}
        <ul className="space-y-2">
          {sales.map(s => {
            const voided = s.status === 'voided';
            return (
              <li key={s.id} className={`rounded-2xl border p-4 ${voided ? 'border-slate-200 bg-slate-50 opacity-70 dark:border-slate-800 dark:bg-slate-900/60' : 'border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-900'}`}>
                <div className="flex flex-wrap items-center gap-3">
                  <span className="font-mono text-sm font-bold text-slate-900 dark:text-white">#{s.saleNumber}</span>
                  <span className="text-[13px] tabular-nums text-slate-600 dark:text-slate-400">
                    {new Date(s.createdAt).toLocaleTimeString('es-CO', { hour: '2-digit', minute: '2-digit' })} · {s.operator}
                  </span>
                  <span className="min-w-0 flex-1 truncate text-sm text-slate-700 dark:text-slate-300">
                    {s.items.map(i => `${i.quantity} × ${i.name}`).join(', ')}
                  </span>
                  <span className={`font-bold tabular-nums ${voided ? 'text-slate-500 line-through' : 'text-slate-900 dark:text-white'}`}>{money(s.total)}</span>
                  {voided ? (
                    <span className="rounded-full border border-rose-200 bg-rose-50 px-2.5 py-0.5 text-xs font-semibold text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300">ANULADA</span>
                  ) : canVoid && voidingId !== s.id ? (
                    <button type="button" onClick={() => { setVoidingId(s.id); setReason(''); setError(''); }}
                      className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-rose-300 bg-white px-3 text-sm font-semibold text-rose-700 hover:bg-rose-50 dark:border-rose-500/40 dark:bg-slate-900 dark:text-rose-300 dark:hover:bg-rose-500/10">
                      <Ban className="h-4 w-4" /> Anular
                    </button>
                  ) : null}
                </div>
                {voided && s.voidReason && (
                  <p className="mt-1.5 text-[13px] text-slate-600 dark:text-slate-400">Motivo: {s.voidReason}</p>
                )}
                {voidingId === s.id && !voided && (
                  <div className="mt-3 flex flex-col gap-2 sm:flex-row">
                    <input
                      autoFocus value={reason} onChange={e => setReason(e.target.value)} maxLength={200}
                      onKeyDown={e => { if (e.key === 'Enter') confirmVoid(s); }}
                      placeholder="Motivo de la anulación (obligatorio)"
                      className="min-h-[44px] flex-1 rounded-xl border border-slate-300 bg-white px-3.5 text-sm text-slate-900 focus:outline-none focus:ring-4 focus:ring-rose-500/20 focus:border-rose-500 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100"
                    />
                    <button type="button" disabled={busy} onClick={() => confirmVoid(s)}
                      className="inline-flex min-h-[44px] items-center justify-center rounded-xl bg-rose-600 px-4 text-sm font-bold text-white hover:bg-rose-700 disabled:opacity-50">
                      {busy ? 'Anulando…' : `Anular venta #${s.saleNumber}`}
                    </button>
                    <button type="button" disabled={busy} onClick={() => { setVoidingId(null); setReason(''); }}
                      className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-800 hover:bg-slate-50 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-100">
                      Cancelar
                    </button>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}
