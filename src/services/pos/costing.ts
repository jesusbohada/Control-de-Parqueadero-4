/**
 * POS de tienda — costo promedio ponderado y totales de una compra.
 * Los costos de compra se registran SIN impuesto (el IVA descontable no es costo).
 */

const r4 = (n: number) => Math.round(n * 10000) / 10000;
const r2 = (n: number) => Math.round(n * 100) / 100;

/**
 * Nuevo costo promedio tras una entrada. Si las existencias previas son cero o negativas,
 * el costo pasa a ser el de la entrada (no tiene sentido promediar contra un saldo inexistente).
 */
export function weightedAverageCost(currentQty: number, currentAvg: number, inQty: number, inUnitCost: number): number {
  if (!(inQty > 0)) return r4(currentAvg);
  if (currentQty <= 0) return r4(inUnitCost);
  return r4((currentQty * currentAvg + inQty * inUnitCost) / (currentQty + inQty));
}

export interface PurchaseLineInput { productId: string; quantity: number; unitCost: number; taxRate: number }
export interface PurchaseLine extends PurchaseLineInput { subtotal: number; tax: number; total: number }

export function validatePurchaseLine(l: PurchaseLineInput): string | null {
  if (!l.productId) return 'Línea sin producto.';
  if (!Number.isFinite(l.quantity) || l.quantity <= 0) return 'La cantidad comprada debe ser mayor que cero.';
  if (Math.round(l.quantity * 1000) / 1000 !== l.quantity) return 'La cantidad admite máximo 3 decimales.';
  if (!Number.isFinite(l.unitCost) || l.unitCost < 0) return 'El costo unitario no puede ser negativo.';
  if (!Number.isFinite(l.taxRate) || l.taxRate < 0 || l.taxRate > 100) return 'Impuesto inválido.';
  return null;
}

/** Totales de la compra: subtotal (sin IVA), IVA y total, redondeados al centavo por línea. */
export function computePurchase(lines: PurchaseLineInput[]): { lines: PurchaseLine[]; subtotal: number; tax: number; total: number } {
  const out = lines.map(l => {
    const subtotal = r2(l.quantity * l.unitCost);
    const tax = r2(subtotal * l.taxRate / 100);
    return { ...l, subtotal, tax, total: r2(subtotal + tax) };
  });
  const sum = (k: 'subtotal' | 'tax' | 'total') => r2(out.reduce((a, l) => a + l[k], 0));
  return { lines: out, subtotal: sum('subtotal'), tax: sum('tax'), total: sum('total') };
}
