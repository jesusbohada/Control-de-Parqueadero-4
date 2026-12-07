/**
 * Rutas del POS de tienda — inventario (Fase 4.3).
 * Consultar: canSellProducts, canManageProducts o canAdjustInventory. Ajustar y contar: canAdjustInventory.
 * Las existencias solo cambian por el libro (`server/posLedger.ts`), siempre dentro de una transacción.
 */
import express from 'express';
import crypto from 'node:crypto';
import pool, { isPostgresReady } from '../../src/db.ts';
import { requirePermission } from '../auth.ts';
import { recordStockMovement, DEFAULT_WAREHOUSE_ID } from '../posLedger.ts';
import { countDelta, isLowStock, ADJUSTMENT_REASONS } from '../../src/services/pos/stock.ts';

const canRead = requirePermission('canSellProducts', 'canManageProducts', 'canAdjustInventory');
const canAdjust = requirePermission('canAdjustInventory');
const MAX_LINES = 2000;

function noDb(res: express.Response) {
  return res.status(503).json({ success: false, error: 'La base de datos no está disponible. El inventario requiere PostgreSQL.' });
}

function validLines(lines: any, field: 'quantity' | 'counted'): string | null {
  if (!Array.isArray(lines) || !lines.length) return 'No hay productos en el documento.';
  if (lines.length > MAX_LINES) return `Máximo ${MAX_LINES} líneas.`;
  const seen = new Set<string>();
  for (const l of lines) {
    if (!l || typeof l.productId !== 'string' || !l.productId) return 'Línea sin producto.';
    if (seen.has(l.productId)) return 'Un producto aparece repetido; agrúpelo en una sola línea.';
    seen.add(l.productId);
    const n = Number(l[field]);
    if (!Number.isFinite(n) || (field === 'counted' && n < 0)) return field === 'counted' ? 'Cantidad contada inválida.' : 'Cantidad inválida.';
  }
  return null;
}

async function audit(client: any, req: express.Request, action: string, details: Record<string, any>) {
  await client.query(
    'INSERT INTO audit_logs (id, terminal_id, timestamp, action, details, operator) VALUES ($1,$2,NOW(),$3,$4,$5)',
    [`audit-${crypto.randomUUID()}`, String(req.headers['x-terminal-id'] || ''), action, JSON.stringify(details), req.auth?.username || ''],
  );
}

async function loadStockProducts(client: any, ids: string[]) {
  const r = await client.query("SELECT id, name, product_type, average_cost FROM pos_products WHERE id = ANY($1)", [ids]);
  return new Map<string, any>(r.rows.map((x: any) => [x.id, x]));
}

export function registerInventoryRoutes(app: express.Express) {
  /** Existencias por producto inventariable, con alerta de mínimo y valorización a costo promedio. */
  app.get('/api/pos/inventory', canRead, async (req, res) => {
    if (!isPostgresReady()) return noDb(res);
    try {
      const q = String(req.query.q || '').trim().toLowerCase();
      const params: any[] = [];
      let where = "p.product_type = 'stock' AND p.is_active = TRUE";
      if (q) { params.push(`%${q}%`); where += ` AND (LOWER(p.name) LIKE $1 OR LOWER(p.sku) LIKE $1)`; }
      const r = await pool.query(`
        SELECT p.id, p.sku, p.name, p.unit, p.min_stock, p.average_cost, p.category_id,
               COALESCE(SUM(l.quantity), 0) AS quantity
        FROM pos_products p LEFT JOIN pos_stock_levels l ON l.product_id = p.id
        WHERE ${where}
        GROUP BY p.id ORDER BY p.name LIMIT 5000`, params);
      let items = r.rows.map(x => {
        const quantity = Number(x.quantity);
        const minStock = Number(x.min_stock) || 0;
        const averageCost = Number(x.average_cost) || 0;
        return {
          productId: x.id, sku: x.sku, name: x.name, unit: x.unit, categoryId: x.category_id,
          quantity, minStock, averageCost, value: Math.round(Math.max(0, quantity) * averageCost * 100) / 100,
          low: isLowStock(quantity, minStock), negative: quantity < 0,
        };
      });
      if (req.query.lowOnly === '1') items = items.filter(i => i.low || i.negative);
      const summary = {
        products: items.length,
        low: items.filter(i => i.low).length,
        negative: items.filter(i => i.negative).length,
        value: Math.round(items.reduce((a, i) => a + i.value, 0) * 100) / 100,
      };
      res.json({ success: true, items, summary, reasons: ADJUSTMENT_REASONS });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  /** Kardex: movimientos de un producto, del más reciente al más antiguo. */
  app.get('/api/pos/inventory/kardex/:productId', canRead, async (req, res) => {
    if (!isPostgresReady()) return noDb(res);
    try {
      const limit = Math.min(Math.max(Number(req.query.limit) || 200, 1), 2000);
      const r = await pool.query(
        `SELECT * FROM pos_stock_movements WHERE product_id = $1 ORDER BY created_at DESC, id DESC LIMIT ${limit}`,
        [req.params.productId],
      );
      res.json({
        success: true,
        movements: r.rows.map(m => ({
          id: m.id, type: m.movement_type, quantity: Number(m.quantity), balanceAfter: Number(m.balance_after),
          unitCost: Number(m.unit_cost), refType: m.ref_type, refId: m.ref_id, notes: m.notes || '', operator: m.operator || '',
          warehouseId: m.warehouse_id, createdAt: m.created_at instanceof Date ? m.created_at.toISOString() : m.created_at,
        })),
      });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  /** Ajuste manual (o inventario inicial). Nunca deja existencias negativas. */
  app.post('/api/pos/inventory/adjustments', canAdjust, async (req, res) => {
    const lineError = validLines(req.body?.lines, 'quantity');
    if (lineError) return res.status(400).json({ success: false, error: lineError });
    const reason = String(req.body?.reason || '').trim();
    if (!ADJUSTMENT_REASONS.includes(reason)) return res.status(400).json({ success: false, error: 'Indique el motivo del ajuste.' });
    const isInitial = reason === 'Inventario inicial';
    if (req.body.lines.some((l: any) => Number(l.quantity) === 0)) return res.status(400).json({ success: false, error: 'Hay líneas con cantidad cero.' });
    if (isInitial && req.body.lines.some((l: any) => Number(l.quantity) < 0)) return res.status(400).json({ success: false, error: 'El inventario inicial solo admite cantidades positivas.' });
    if (!isPostgresReady()) return noDb(res);

    const docId = `adj-${crypto.randomUUID()}`;
    const notes = String(req.body?.notes || '').slice(0, 200);
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const products = await loadStockProducts(client, req.body.lines.map((l: any) => l.productId));
      const results = [];
      for (const l of req.body.lines) {
        const p = products.get(l.productId);
        if (!p) throw Object.assign(new Error(`El producto ${l.productId} no existe.`), { status: 400 });
        if (p.product_type !== 'stock') throw Object.assign(new Error(`${p.name} no maneja inventario.`), { status: 400 });
        const mv = await recordStockMovement(client, {
          productId: p.id, warehouseId: req.body.warehouseId || DEFAULT_WAREHOUSE_ID, type: isInitial ? 'inicial' : 'ajuste',
          quantity: Number(l.quantity), unitCost: Number(p.average_cost) || 0, refType: 'adjustment', refId: docId,
          notes: [reason, notes].filter(Boolean).join(' · '), operator: req.auth?.username || '', allowNegative: false,
        });
        results.push({ productId: p.id, name: p.name, quantity: Number(l.quantity), balanceAfter: mv.balanceAfter });
      }
      await audit(client, req, 'POS_STOCK_ADJUSTMENT', { docId, reason, notes, lines: results });
      await client.query('COMMIT');
      res.json({ success: true, docId, results });
    } catch (err: any) {
      await client.query('ROLLBACK').catch(() => {});
      res.status(err.status || 500).json({ success: false, error: err.message });
    } finally {
      client.release();
    }
  });

  /** Conteo físico: registra la diferencia entre lo contado y lo que dice el sistema. */
  app.post('/api/pos/inventory/counts', canAdjust, async (req, res) => {
    const lineError = validLines(req.body?.lines, 'counted');
    if (lineError) return res.status(400).json({ success: false, error: lineError });
    if (!isPostgresReady()) return noDb(res);

    const docId = `count-${crypto.randomUUID()}`;
    const warehouseId = req.body.warehouseId || DEFAULT_WAREHOUSE_ID;
    const notes = String(req.body?.notes || '').slice(0, 200);
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const products = await loadStockProducts(client, req.body.lines.map((l: any) => l.productId));
      const results = [];
      for (const l of req.body.lines) {
        const p = products.get(l.productId);
        if (!p) throw Object.assign(new Error(`El producto ${l.productId} no existe.`), { status: 400 });
        if (p.product_type !== 'stock') throw Object.assign(new Error(`${p.name} no maneja inventario.`), { status: 400 });
        await client.query('INSERT INTO pos_stock_levels (product_id, warehouse_id, quantity) VALUES ($1,$2,0) ON CONFLICT DO NOTHING', [p.id, warehouseId]);
        const cur = await client.query('SELECT quantity FROM pos_stock_levels WHERE product_id = $1 AND warehouse_id = $2 FOR UPDATE', [p.id, warehouseId]);
        const system = Number(cur.rows[0].quantity);
        const counted = Number(l.counted);
        const delta = countDelta(system, counted);
        if (delta !== 0) {
          await recordStockMovement(client, {
            productId: p.id, warehouseId, type: 'conteo', quantity: delta, unitCost: Number(p.average_cost) || 0,
            refType: 'count', refId: docId, notes: notes || 'Conteo físico', operator: req.auth?.username || '', allowNegative: false,
          });
        }
        results.push({ productId: p.id, name: p.name, system, counted, difference: delta });
      }
      await audit(client, req, 'POS_STOCK_COUNT', { docId, notes, differences: results.filter(r => r.difference !== 0) });
      await client.query('COMMIT');
      res.json({ success: true, docId, results });
    } catch (err: any) {
      await client.query('ROLLBACK').catch(() => {});
      res.status(err.status || 500).json({ success: false, error: err.message });
    } finally {
      client.release();
    }
  });

  /** Verificación: los saldos deben ser exactamente la suma del libro. */
  app.get('/api/pos/inventory/verify', canAdjust, async (_req, res) => {
    if (!isPostgresReady()) return noDb(res);
    try {
      const r = await pool.query(`
        SELECT COALESCE(l.product_id, m.product_id) AS product_id, COALESCE(l.warehouse_id, m.warehouse_id) AS warehouse_id,
               COALESCE(l.quantity, 0) AS level, COALESCE(m.total, 0) AS ledger
        FROM pos_stock_levels l
        FULL OUTER JOIN (SELECT product_id, warehouse_id, SUM(quantity) AS total FROM pos_stock_movements GROUP BY product_id, warehouse_id) m
          ON m.product_id = l.product_id AND m.warehouse_id = l.warehouse_id
        WHERE COALESCE(l.quantity, 0) <> COALESCE(m.total, 0)`);
      res.json({ success: true, ok: r.rows.length === 0, mismatches: r.rows.map(x => ({ productId: x.product_id, warehouseId: x.warehouse_id, level: Number(x.level), ledger: Number(x.ledger) })) });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });
}
