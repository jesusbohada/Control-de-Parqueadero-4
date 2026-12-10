/**
 * POS de tienda — cálculo de una venta. Todo en CENTAVOS ENTEROS (nunca flotantes).
 * Los precios del catálogo traen el impuesto incluido: la base gravable se calcula hacia atrás.
 * Lo usan la pantalla (vista previa) y el servidor (cálculo definitivo); deben coincidir.
 */

export interface SaleLineInput {
  productId: string;
  sku: string;
  name: string;
  quantity: number;          // admite fracciones (KG, LT) con hasta 3 decimales
  unitPriceCents: number;    // precio unitario con impuesto incluido
  taxId: string | null;
  taxRate: number;           // porcentaje, ej. 19
  taxKind?: string;          // IVA | INC
  discountPct?: number;      // 0..100 sobre la línea
  unitCostCents?: number;
}

export interface SaleLine extends SaleLineInput {
  grossCents: number;        // precio × cantidad
  discountCents: number;
  totalCents: number;        // lo que paga el cliente por la línea (impuesto incluido)
  baseCents: number;         // base gravable
  taxCents: number;
}

export interface TaxSummary { taxId: string | null; rate: number; kind: string; baseCents: number; taxCents: number }

export interface SaleTotals {
  lines: SaleLine[];
  grossCents: number;
  discountCents: number;
  baseCents: number;
  taxCents: number;
  totalCents: number;
  taxes: TaxSummary[];
}

export interface PaymentInput { method: string; amountCents: number; reference?: string }

export interface PaymentCheck {
  ok: boolean;
  error?: string;
  paidCents: number;
  changeCents: number;       // vueltas (solo de efectivo)
}

const qty3 = (q: number) => Math.round(q * 1000) / 1000;

/** Redondea al peso entero (100 centavos), mitad hacia arriba. */
export const roundToPeso = (cents: number) => Math.round(cents / 100) * 100;

export function validateLine(l: SaleLineInput): string | null {
  if (!Number.isFinite(l.quantity) || l.quantity <= 0) return `Cantidad inválida para ${l.name}.`;
  if (qty3(l.quantity) !== l.quantity) return `La cantidad de ${l.name} admite máximo 3 decimales.`;
  if (!Number.isInteger(l.unitPriceCents) || l.unitPriceCents < 0) return `Precio inválido para ${l.name}.`;
  const d = l.discountPct ?? 0;
  if (!Number.isFinite(d) || d < 0 || d > 100) return `Descuento inválido para ${l.name}.`;
  if (!Number.isFinite(l.taxRate) || l.taxRate < 0 || l.taxRate > 100) return `Impuesto inválido para ${l.name}.`;
  return null;
}

export function computeLine(l: SaleLineInput): SaleLine {
  const grossCents = roundToPeso(l.unitPriceCents * l.quantity);
  const discountCents = roundToPeso(grossCents * (l.discountPct ?? 0) / 100);
  const totalCents = grossCents - discountCents;
  const baseCents = Math.round(totalCents / (1 + l.taxRate / 100));
  return { ...l, grossCents, discountCents, totalCents, baseCents, taxCents: totalCents - baseCents };
}

/**
 * Calcula la venta. `globalDiscountPct` se aplica a cada línea (sumado al de la línea, máximo 100 %),
 * para que la base y el impuesto de cada tarifa queden correctos.
 */
export function computeSale(inputs: SaleLineInput[], globalDiscountPct = 0): SaleTotals {
  const lines = inputs.map(l => computeLine({ ...l, discountPct: Math.min(100, (l.discountPct ?? 0) + globalDiscountPct) }));
  const sum = (k: keyof SaleLine) => lines.reduce((a, l) => a + (l[k] as number), 0);
  const byTax = new Map<string, TaxSummary>();
  for (const l of lines) {
    const key = `${l.taxId ?? 'none'}|${l.taxRate}`;
    const t = byTax.get(key) || { taxId: l.taxId, rate: l.taxRate, kind: l.taxKind || 'IVA', baseCents: 0, taxCents: 0 };
    t.baseCents += l.baseCents;
    t.taxCents += l.taxCents;
    byTax.set(key, t);
  }
  return {
    lines,
    grossCents: sum('grossCents'),
    discountCents: sum('discountCents'),
    baseCents: sum('baseCents'),
    taxCents: sum('taxCents'),
    totalCents: sum('totalCents'),
    taxes: [...byTax.values()].sort((a, b) => a.rate - b.rate),
  };
}

/**
 * Valida los pagos contra el total. Solo el efectivo puede exceder lo que falta (da vueltas);
 * tarjeta, transferencias y billeteras deben ser exactas.
 */
export function checkPayments(totalCents: number, payments: PaymentInput[]): PaymentCheck {
  const paidCents = payments.reduce((a, p) => a + p.amountCents, 0);
  if (payments.some(p => !Number.isInteger(p.amountCents) || p.amountCents <= 0)) {
    return { ok: false, error: 'Cada pago debe ser mayor que cero.', paidCents, changeCents: 0 };
  }
  const nonCash = payments.filter(p => p.method !== 'cash').reduce((a, p) => a + p.amountCents, 0);
  if (nonCash > totalCents) {
    return { ok: false, error: 'Los pagos que no son en efectivo superan el total.', paidCents, changeCents: 0 };
  }
  if (paidCents < totalCents) {
    return { ok: false, error: 'El pago no cubre el total de la venta.', paidCents, changeCents: 0 };
  }
  return { ok: true, paidCents, changeCents: paidCents - totalCents };
}

/**
 * Lo que una venta dejó en caja por medio de pago: suma los pagos de cada medio y al efectivo
 * le resta las vueltas. Sirve para sumar la venta al turno y para revertirla al anularla.
 */
export function netByMethod(payments: { method: string; amount: number }[], change: number): Record<string, number> {
  const cents: Record<string, number> = {};
  for (const p of payments) cents[p.method] = (cents[p.method] || 0) + Math.round(p.amount * 100);
  if (change > 0) cents.cash = (cents.cash || 0) - Math.round(change * 100);
  const out: Record<string, number> = {};
  for (const [m, c] of Object.entries(cents)) if (c > 0) out[m] = c / 100;
  return out;
}

/** Motivo de anulación: obligatorio, de 5 a 200 caracteres. Devuelve el motivo limpio o null. */
export function cleanVoidReason(reason: unknown): string | null {
  const r = String(reason ?? '').trim().replace(/\s+/g, ' ');
  return r.length >= 5 ? r.slice(0, 200) : null;
}
