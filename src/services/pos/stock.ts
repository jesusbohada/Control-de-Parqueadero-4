/**
 * POS de tienda — reglas del inventario. Las existencias SOLO cambian por movimientos del libro
 * (`pos_stock_movements`); `pos_stock_levels` es el saldo acumulado y siempre debe igualar la suma del libro.
 */

export type StockMovementType = 'inicial' | 'compra' | 'venta' | 'devolucion' | 'ajuste' | 'conteo' | 'traslado_out' | 'traslado_in';

export const MOVEMENT_LABELS: Record<StockMovementType, string> = {
  inicial: 'Inventario inicial',
  compra: 'Compra',
  venta: 'Venta',
  devolucion: 'Devolución',
  ajuste: 'Ajuste',
  conteo: 'Conteo físico',
  traslado_out: 'Traslado (salida)',
  traslado_in: 'Traslado (entrada)',
};

/** Signo obligatorio por tipo: 1 solo entradas, -1 solo salidas, 0 cualquiera (ajuste/conteo). */
const SIGN: Record<StockMovementType, 1 | -1 | 0> = {
  inicial: 1, compra: 1, devolucion: 1, traslado_in: 1,
  venta: -1, traslado_out: -1,
  ajuste: 0, conteo: 0,
};

export const ADJUSTMENT_REASONS = ['Inventario inicial', 'Avería / daño', 'Vencimiento', 'Pérdida / robo', 'Consumo interno', 'Corrección', 'Otro'];

const q3 = (n: number) => Math.round(n * 1000) / 1000;

export function validateMovement(type: StockMovementType, quantity: number): string | null {
  if (!(type in SIGN)) return `Tipo de movimiento desconocido: ${type}.`;
  if (!Number.isFinite(quantity) || quantity === 0) return 'La cantidad del movimiento no puede ser cero.';
  if (q3(quantity) !== quantity) return 'La cantidad admite máximo 3 decimales.';
  const s = SIGN[type];
  if (s === 1 && quantity < 0) return `Un movimiento de ${MOVEMENT_LABELS[type]} debe sumar existencias.`;
  if (s === -1 && quantity > 0) return `Un movimiento de ${MOVEMENT_LABELS[type]} debe restar existencias.`;
  return null;
}

/** Diferencia que registra un conteo físico: lo contado menos lo que dice el sistema. */
export const countDelta = (systemQty: number, countedQty: number) => q3(countedQty - systemQty);

/** Saldo resultante; con `allowNegative=false` devuelve null si quedaría negativo. */
export function nextBalance(current: number, quantity: number, allowNegative: boolean): number | null {
  const b = q3(current + quantity);
  return !allowNegative && b < 0 ? null : b;
}

export const isLowStock = (quantity: number, minStock: number) => minStock > 0 && quantity <= minStock;

/** Recalcula saldos desde el libro (para verificar o reconstruir `pos_stock_levels`). */
export function balancesFromLedger(movements: { productId: string; warehouseId: string; quantity: number }[]): Map<string, number> {
  const m = new Map<string, number>();
  for (const mv of movements) {
    const k = `${mv.productId}|${mv.warehouseId}`;
    m.set(k, q3((m.get(k) || 0) + mv.quantity));
  }
  return m;
}
