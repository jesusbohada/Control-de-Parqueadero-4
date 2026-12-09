/**
 * Rutas del POS de tienda — ventas de mostrador (Fase 4.2).
 * El servidor RECALCULA precios, impuestos y totales desde el catálogo: nunca usa los del navegador.
 * Una venta se guarda en una sola transacción (venta + ítems + pagos), o no se guarda.
 * Vender: canSellProducts. Aplicar descuentos: canManageProducts (supervisor/maestro).
 * Anular: canVoidProductSales, solo ventas del turno abierto (Fase 4.8).
 */
import express from 'express';
import crypto from 'node:crypto';
import pool, { isPostgresReady } from '../../src/db.ts';
import { requirePermission, hasPermission } from '../auth.ts';
import { computeSale, checkPayments, validateLine, SaleLineInput, PaymentInput, netByMethod, cleanVoidReason } from '../../src/services/pos/totals.ts';
import { recordStockMovement } from '../posLedger.ts';
import { isLowStock } from '../../src/services/pos/stock.ts';

const canSell = requirePermission('canSellProducts');
const canVoid = requirePermission('canVoidProductSales');
const MAX_LINES = 300;
const PAYMENT_METHODS = new Set(['cash', 'card', 'wallet', 'qr', 'bre_b', 'transfer', 'nequi', 'daviplata', 'qr_bancolombia']);

const newId = (prefix: string) => `${prefix}-${crypto.randomUUID()}`;
const pesos = (cents: number) => cents / 100;
const toCentsInt = (v: unknown) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.round(n * 100) : NaN;
};

export interface SaleRequestItem { productId: string; quantity: number; discountPct?: number }

/** Valida la forma del cuerpo antes de tocar la base. Devuelve el error o null. */
export function validateSaleRequest(body: any): string | null {
  const items = body?.items;
  if (!Array.isArray(items) || items.length === 0) return 'La venta no tiene productos.';
  if (items.length > MAX_LINES) return `Máximo ${MAX_LINES} líneas por venta.`;
  for (const it of items) {
    if (!it || typeof it.productId !== 'string' || !it.productId) return 'Línea sin producto.';
    const q = Number(it.quantity);
    if (!Number.isFinite(q) || q <= 0) return 'Cantidad inválida.';
  }
  const payments = body?.payments;
  if (!Array.isArray(payments)) return 'Faltan los pagos.';
  for (const p of payments) {
    if (!p || !PAYMENT_METHODS.has(p.method)) return `Medio de pago no válido: ${p?.method}.`;
    if (!Number.isFinite(toCentsInt(p.amount))) return 'Monto de pago inválido.';
  }
  if (!body?.shiftId || typeof body.shiftId !== 'string') return 'No hay un turno abierto para registrar la venta.';
  return null;
}

function rowToSale(s: any, items: any[] = [], payments: any[] = []) {
  return {
    id: s.id,
    saleNumber: Number(s.sale_number),
    shiftId: s.shift_id,
    terminalId: s.terminal_id,
    operator: s.operator,
    createdAt: s.created_at instanceof Date ? s.created_at.toISOString() : s.created_at,
    grossTotal: Number(s.gross_total),
    discountTotal: Number(s.discount_total),
    baseTotal: Number(s.base_total),
    taxTotal: Number(s.tax_total),
    total: Number(s.total),
    paidTotal: Number(s.paid_total),
    change: Number(s.change_amount),
    status: s.status,
    voidedAt: s.details?.voidedAt || null,
    voidedBy: s.details?.voidedBy || null,
    voidReason: s.details?.voidReason || null,
    taxes: (s.details?.taxes || []),
    items: items.map(i => ({
      productId: i.product_id, sku: i.sku, name: i.name, quantity: Number(i.quantity), unitPrice: Number(i.unit_price),
      discount: Number(i.discount), taxId: i.tax_id, taxRate: Number(i.tax_rate), base: Number(i.base), tax: Number(i.tax), total: Number(i.total),
    })),
    payments: payments.map(p => ({ method: p.method, amount: Number(p.amount), reference: p.reference || '' })),
  };
}

export function registerSaleRoutes(app: express.Express) {
  app.post('/api/pos/sales', canSell, async (req, res) => {
    const shapeError = validateSaleRequest(req.body);
    if (shapeError) return res.status(400).json({ success: false, error: shapeError });
    if (!isPostgresReady()) return res.status(503).json({ success: false, error: 'La base de datos no está disponible; no se puede registrar la venta.' });

    const items: SaleRequestItem[] = req.body.items;
    const globalDiscountPct = Number(req.body.globalDiscountPct || 0);
    const wantsDiscount = globalDiscountPct > 0 || items.some(i => Number(i.discountPct || 0) > 0);
    if (!Number.isFinite(globalDiscountPct) || globalDiscountPct < 0 || globalDiscountPct > 100) {
      return res.status(400).json({ success: false, error: 'Descuento global inválido.' });
    }
    if (wantsDiscount && !(await hasPermission(req, 'canManageProducts'))) {
      return res.status(403).json({ success: false, code: 'FORBIDDEN', error: 'No tiene permiso para aplicar descuentos.' });
    }

    const client = await pool.connect();
    try {
      // Catálogo e impuestos vigentes (fuente de verdad de precios).
      const ids = [...new Set(items.map(i => i.productId))];
      const prod = await client.query(
        `SELECT p.id, p.sku, p.name, p.sale_price, p.average_cost, p.is_active, p.tax_id, p.product_type, p.min_stock, t.rate AS tax_rate, t.kind AS tax_kind
         FROM pos_products p LEFT JOIN pos_taxes t ON t.id = p.tax_id WHERE p.id = ANY($1)`, [ids]);
      const byId = new Map(prod.rows.map(r => [r.id, r]));

      const lines: SaleLineInput[] = [];
      for (const it of items) {
        const p = byId.get(it.productId);
        if (!p) return res.status(400).json({ success: false, error: `El producto ${it.productId} no existe.` });
        if (p.is_active === false) return res.status(400).json({ success: false, error: `El producto ${p.name} está inactivo.` });
        const line: SaleLineInput = {
          productId: p.id, sku: p.sku, name: p.name, quantity: Number(it.quantity),
          unitPriceCents: Math.round(Number(p.sale_price) * 100),
          taxId: p.tax_id, taxRate: Number(p.tax_rate) || 0, taxKind: p.tax_kind || 'IVA',
          discountPct: Number(it.discountPct || 0),
          unitCostCents: Math.round(Number(p.average_cost) * 100),
        };
        const err = validateLine(line);
        if (err) return res.status(400).json({ success: false, error: err });
        lines.push(line);
      }

      const totals = computeSale(lines, globalDiscountPct);
      const payments: PaymentInput[] = req.body.payments.map((p: any) => ({
        method: p.method, amountCents: toCentsInt(p.amount), reference: String(p.reference || '').slice(0, 120),
      }));
      const pay = checkPayments(totals.totalCents, payments);
      if (!pay.ok) return res.status(400).json({ success: false, error: pay.error });

      // El cliente pudo mostrar otro total (precio cambiado mientras vendía): se avisa en vez de cobrar distinto.
      if (req.body.expectedTotal != null && toCentsInt(req.body.expectedTotal) !== totals.totalCents) {
        return res.status(409).json({ success: false, code: 'TOTAL_CHANGED', error: `El total cambió a $ ${pesos(totals.totalCents).toLocaleString('es-CO')} (precios actualizados). Revise y cobre de nuevo.`, total: pesos(totals.totalCents) });
      }

      const id = newId('sale');
      await client.query('BEGIN');
      const ins = await client.query(`
        INSERT INTO pos_sales (id, shift_id, terminal_id, operator, gross_total, discount_total, base_total, tax_total, total, paid_total, change_amount, status, details)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,'completed',$12) RETURNING *
      `, [id, req.body.shiftId, String(req.body.terminalId || req.headers['x-terminal-id'] || '').slice(0, 100), req.auth?.username || '',
          pesos(totals.grossCents), pesos(totals.discountCents), pesos(totals.baseCents), pesos(totals.taxCents), pesos(totals.totalCents),
          pesos(pay.paidCents), pesos(pay.changeCents),
          JSON.stringify({ globalDiscountPct, taxes: totals.taxes.map(t => ({ ...t, base: pesos(t.baseCents), tax: pesos(t.taxCents) })) })]);
      for (const l of totals.lines) {
        await client.query(`
          INSERT INTO pos_sale_items (id, sale_id, product_id, sku, name, quantity, unit_price, discount, tax_id, tax_rate, base, tax, total, unit_cost)
          VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)
        `, [newId('si'), id, l.productId, l.sku, l.name, l.quantity, pesos(l.unitPriceCents), pesos(l.discountCents), l.taxId, l.taxRate,
            pesos(l.baseCents), pesos(l.taxCents), pesos(l.totalCents), pesos(l.unitCostCents || 0)]);
      }
      // Inventario: cada producto inventariable descuenta existencias en esta misma transacción.
      // Se permite quedar en negativo (no frenar la fila); se avisa como alerta.
      const stockAlerts: { productId: string; name: string; balance: number; minStock: number }[] = [];
      const qtyByProduct = new Map<string, number>();
      for (const l of totals.lines) qtyByProduct.set(l.productId, Math.round(((qtyByProduct.get(l.productId) || 0) + l.quantity) * 1000) / 1000);
      for (const [productId, qty] of qtyByProduct) {
        const p = byId.get(productId);
        if (p?.product_type !== 'stock') continue;
        const mv = await recordStockMovement(client, {
          productId, type: 'venta', quantity: -qty, unitCost: Number(p.average_cost) || 0,
          refType: 'sale', refId: id, notes: `Venta #${ins.rows[0].sale_number}`, operator: req.auth?.username || '', allowNegative: true,
        });
        if (mv.balanceAfter < 0 || isLowStock(mv.balanceAfter, Number(p.min_stock) || 0)) {
          stockAlerts.push({ productId, name: p.name, balance: mv.balanceAfter, minStock: Number(p.min_stock) || 0 });
        }
      }
      for (const p of payments) {
        await client.query('INSERT INTO pos_sale_payments (id, sale_id, method, amount, reference) VALUES ($1,$2,$3,$4,$5)',
          [newId('sp'), id, p.method, pesos(p.amountCents), p.reference || null]);
      }
      if (totals.discountCents > 0) {
        await client.query(
          'INSERT INTO audit_logs (id, terminal_id, timestamp, action, details, operator) VALUES ($1,$2,NOW(),$3,$4,$5)',
          [newId('audit'), ins.rows[0].terminal_id, 'POS_SALE_DISCOUNT', JSON.stringify({ saleId: id, saleNumber: Number(ins.rows[0].sale_number), discount: pesos(totals.discountCents), globalDiscountPct }), req.auth?.username || ''],
        );
      }
      await client.query('COMMIT');

      const sale = rowToSale(ins.rows[0]);
      sale.items = totals.lines.map(l => ({
        productId: l.productId, sku: l.sku, name: l.name, quantity: l.quantity, unitPrice: pesos(l.unitPriceCents), discount: pesos(l.discountCents),
        taxId: l.taxId, taxRate: l.taxRate, base: pesos(l.baseCents), tax: pesos(l.taxCents), total: pesos(l.totalCents),
      }));
      sale.payments = payments.map(p => ({ method: p.method, amount: pesos(p.amountCents), reference: p.reference || '' }));
      res.json({ success: true, sale, stockAlerts });
    } catch (err: any) {
      await client.query('ROLLBACK').catch(() => {});
      res.status(500).json({ success: false, error: err.message });
    } finally {
      client.release();
    }
  });

  /**
   * Anular una venta del turno abierto, todo o nada: marca la venta como anulada, devuelve las
   * existencias por el libro (movimiento `devolucion`) y audita. Responde lo que hay que revertir
   * en el turno por medio de pago; el turno vive en el cliente, que deja esos ingresos en $0.
   */
  app.post('/api/pos/sales/:id/void', canVoid, async (req, res) => {
    const reason = cleanVoidReason(req.body?.reason);
    if (!reason) return res.status(400).json({ success: false, error: 'Escriba el motivo de la anulación (mínimo 5 caracteres).' });
    const shiftId = String(req.body?.shiftId || '');
    if (!shiftId) return res.status(400).json({ success: false, error: 'No hay un turno abierto.' });
    if (!isPostgresReady()) return res.status(503).json({ success: false, error: 'La base de datos no está disponible.' });
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const s = await client.query('SELECT * FROM pos_sales WHERE id = $1 FOR UPDATE', [req.params.id]);
      const sale = s.rows[0];
      if (!sale) throw Object.assign(new Error('La venta no existe.'), { status: 404 });
      if (sale.status === 'voided') throw Object.assign(new Error(`La venta #${sale.sale_number} ya estaba anulada.`), { status: 409 });
      if (sale.shift_id !== shiftId) {
        throw Object.assign(new Error(`La venta #${sale.sale_number} es de otro turno: solo se anulan ventas del turno abierto.`), { status: 409 });
      }
      const [it, pa] = await Promise.all([
        client.query(`SELECT i.product_id, i.quantity, i.unit_cost, p.product_type FROM pos_sale_items i
                      LEFT JOIN pos_products p ON p.id = i.product_id WHERE i.sale_id = $1`, [sale.id]),
        client.query('SELECT method, amount FROM pos_sale_payments WHERE sale_id = $1', [sale.id]),
      ]);
      const qtyByProduct = new Map<string, { qty: number; cost: number }>();
      for (const i of it.rows) {
        if (i.product_type !== 'stock') continue;
        const cur = qtyByProduct.get(i.product_id) || { qty: 0, cost: Number(i.unit_cost) || 0 };
        cur.qty = Math.round((cur.qty + Number(i.quantity)) * 1000) / 1000;
        qtyByProduct.set(i.product_id, cur);
      }
      for (const [productId, v] of qtyByProduct) {
        await recordStockMovement(client, {
          productId, type: 'devolucion', quantity: v.qty, unitCost: v.cost, refType: 'sale_void', refId: sale.id,
          notes: `Anulación venta #${sale.sale_number}: ${reason}`, operator: req.auth?.username || '', allowNegative: true,
        });
      }
      const voidInfo = { voidedAt: new Date().toISOString(), voidedBy: req.auth?.username || '', voidReason: reason };
      await client.query(`UPDATE pos_sales SET status = 'voided', details = COALESCE(details, '{}'::jsonb) || $2::jsonb WHERE id = $1`,
        [sale.id, JSON.stringify(voidInfo)]);
      const reversed = netByMethod(pa.rows.map(p => ({ method: p.method, amount: Number(p.amount) })), Number(sale.change_amount));
      await client.query(
        'INSERT INTO audit_logs (id, terminal_id, timestamp, action, details, operator) VALUES ($1,$2,NOW(),$3,$4,$5)',
        [newId('audit'), String(req.headers['x-terminal-id'] || sale.terminal_id || ''), 'POS_SALE_VOIDED',
          JSON.stringify({ saleId: sale.id, saleNumber: Number(sale.sale_number), total: Number(sale.total), reversed, reason, shiftId }), req.auth?.username || ''],
      );
      await client.query('COMMIT');
      res.json({ success: true, saleId: sale.id, saleNumber: Number(sale.sale_number), reversed, ...voidInfo });
    } catch (err: any) {
      await client.query('ROLLBACK').catch(() => {});
      res.status(err.status || 500).json({ success: false, error: err.message });
    } finally {
      client.release();
    }
  });

  /** Ventas de un turno (o las últimas), para el cierre y la reimpresión. */
  app.get('/api/pos/sales', canSell, async (req, res) => {
    if (!isPostgresReady()) return res.status(503).json({ success: false, error: 'La base de datos no está disponible.' });
    try {
      const shiftId = String(req.query.shiftId || '');
      const limit = Math.min(Math.max(Number(req.query.limit) || 100, 1), 1000);
      const s = shiftId
        ? await pool.query('SELECT * FROM pos_sales WHERE shift_id = $1 ORDER BY sale_number DESC LIMIT ' + limit, [shiftId])
        : await pool.query('SELECT * FROM pos_sales ORDER BY sale_number DESC LIMIT ' + limit);
      const ids = s.rows.map(r => r.id);
      const [it, pa] = ids.length
        ? await Promise.all([
            pool.query('SELECT * FROM pos_sale_items WHERE sale_id = ANY($1)', [ids]),
            pool.query('SELECT * FROM pos_sale_payments WHERE sale_id = ANY($1)', [ids]),
          ])
        : [{ rows: [] as any[] }, { rows: [] as any[] }];
      const group = (rows: any[]) => rows.reduce((m, r) => m.set(r.sale_id, [...(m.get(r.sale_id) || []), r]), new Map<string, any[]>());
      const gi = group(it.rows), gp = group(pa.rows);
      const sales = s.rows.map(r => rowToSale(r, gi.get(r.id), gp.get(r.id)));
      const active = sales.filter(x => x.status !== 'voided');
      const summary = {
        count: active.length,
        voidedCount: sales.length - active.length,
        total: active.reduce((a, x) => a + x.total, 0),
        // Lo que queda en caja por medio de pago: al efectivo se le restan las vueltas.
        byMethod: active.reduce((m: Record<string, number>, x) => {
          for (const p of x.payments) m[p.method] = (m[p.method] || 0) + p.amount;
          if (x.change) m.cash = (m.cash || 0) - x.change;
          return m;
        }, {}),
      };
      res.json({ success: true, sales, summary });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });
}
