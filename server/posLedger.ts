/**
 * Libro de inventario del POS: única forma de cambiar existencias.
 * Debe llamarse dentro de una transacción abierta (BEGIN ... COMMIT) con el mismo `client`.
 * Bloquea la fila del saldo (FOR UPDATE) para que dos cajas no pisen la misma existencia.
 */
import crypto from 'node:crypto';
import { validateMovement, nextBalance, StockMovementType } from '../src/services/pos/stock.ts';

export const DEFAULT_WAREHOUSE_ID = 'bodega-principal';

export interface StockMovementInput {
  productId: string;
  warehouseId?: string;
  type: StockMovementType;
  quantity: number;          // con signo
  unitCost?: number;         // pesos
  refType?: string;
  refId?: string;
  notes?: string;
  operator?: string;
  allowNegative?: boolean;   // ventas: sí (no frenar la fila); ajustes: no
}

export class StockError extends Error {
  status = 400;
}

export async function recordStockMovement(client: any, m: StockMovementInput): Promise<{ id: string; balanceAfter: number }> {
  const err = validateMovement(m.type, m.quantity);
  if (err) throw new StockError(err);
  const warehouseId = m.warehouseId || DEFAULT_WAREHOUSE_ID;

  await client.query(
    'INSERT INTO pos_stock_levels (product_id, warehouse_id, quantity) VALUES ($1,$2,0) ON CONFLICT DO NOTHING',
    [m.productId, warehouseId],
  );
  const cur = await client.query(
    'SELECT quantity FROM pos_stock_levels WHERE product_id = $1 AND warehouse_id = $2 FOR UPDATE',
    [m.productId, warehouseId],
  );
  const balance = nextBalance(Number(cur.rows[0]?.quantity || 0), m.quantity, m.allowNegative ?? false);
  if (balance === null) {
    throw new StockError(`Existencias insuficientes: hay ${Number(cur.rows[0]?.quantity || 0)} y se intenta retirar ${-m.quantity}.`);
  }
  await client.query(
    'UPDATE pos_stock_levels SET quantity = $3, updated_at = NOW() WHERE product_id = $1 AND warehouse_id = $2',
    [m.productId, warehouseId, balance],
  );
  const id = `mov-${crypto.randomUUID()}`;
  await client.query(`
    INSERT INTO pos_stock_movements (id, product_id, warehouse_id, movement_type, quantity, balance_after, unit_cost, ref_type, ref_id, notes, operator)
    VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
  `, [id, m.productId, warehouseId, m.type, m.quantity, balance, m.unitCost || 0, m.refType || null, m.refId || null, (m.notes || '').slice(0, 255) || null, m.operator || null]);
  return { id, balanceAfter: balance };
}
