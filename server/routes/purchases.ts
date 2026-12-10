/**
 * Rutas del POS de tienda — proveedores y compras (Fase 4.4). Permiso: canManagePurchases.
 * Recibir una compra, en una sola transacción: registra la compra, actualiza el costo promedio
 * ponderado de cada producto y suma existencias por el libro de inventario.
 * Opcional (Fase 4.8): `payFromShiftId` marca la compra como pagada en efectivo desde ese turno;
 * el turno vive en el cliente, que registra el egreso.
 */
import express from 'express';
import crypto from 'node:crypto';
import pool, { isPostgresReady } from '../../src/db.ts';
import { requirePermission } from '../auth.ts';
import { recordStockMovement, DEFAULT_WAREHOUSE_ID } from '../posLedger.ts';
import { weightedAverageCost, computePurchase, validatePurchaseLine, PurchaseLineInput } from '../../src/services/pos/costing.ts';

const canManage = requirePermission('canManagePurchases');
const MAX_LINES = 500;
const newId = (p: string) => `${p}-${crypto.randomUUID()}`;
const clean = (v: unknown, max: number) => String(v ?? '').trim().slice(0, max);

function noDb(res: express.Response) {
  return res.status(503).json({ success: false, error: 'La base de datos no está disponible. Las compras requieren PostgreSQL.' });
}

const rowToSupplier = (r: any) => ({
  id: r.id, nit: r.nit || '', name: r.name, contact: r.contact || '', phone: r.phone || '', email: r.email || '', address: r.address || '', isActive: r.is_active !== false,
});

export function registerPurchaseRoutes(app: express.Express) {
  // ---------------- Proveedores ----------------
  app.get('/api/pos/suppliers', canManage, async (_req, res) => {
    if (!isPostgresReady()) return noDb(res);
    try {
      const r = await pool.query('SELECT * FROM pos_suppliers ORDER BY name');
      res.json({ success: true, suppliers: r.rows.map(rowToSupplier) });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  app.post('/api/pos/suppliers', canManage, async (req, res) => {
    const name = clean(req.body?.name, 200);
    if (!name) return res.status(400).json({ success: false, error: 'El nombre del proveedor es obligatorio.' });
    if (!isPostgresReady()) return noDb(res);
    const s = {
      id: clean(req.body?.id, 100) || newId('sup'), nit: clean(req.body?.nit, 30), name, contact: clean(req.body?.contact, 150),
      phone: clean(req.body?.phone, 50), email: clean(req.body?.email, 150), address: clean(req.body?.address, 255), isActive: req.body?.isActive !== false,
    };
    try {
      if (s.nit) {
        const dup = await pool.query('SELECT id FROM pos_suppliers WHERE nit = $1 AND id <> $2', [s.nit, s.id]);
        if (dup.rows.length) return res.status(409).json({ success: false, error: `Ya existe un proveedor con NIT ${s.nit}.` });
      }
      await pool.query(`
        INSERT INTO pos_suppliers (id, nit, name, contact, phone, email, address, is_active) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
        ON CONFLICT (id) DO UPDATE SET nit=EXCLUDED.nit, name=EXCLUDED.name, contact=EXCLUDED.contact, phone=EXCLUDED.phone,
          email=EXCLUDED.email, address=EXCLUDED.address, is_active=EXCLUDED.is_active
      `, [s.id, s.nit || null, s.name, s.contact, s.phone, s.email, s.address, s.isActive]);
      res.json({ success: true, supplier: s });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  // ---------------- Compras ----------------
  app.get('/api/pos/purchases', canManage, async (req, res) => {
    if (!isPostgresReady()) return noDb(res);
    try {
      const limit = Math.min(Math.max(Number(req.query.limit) || 100, 1), 1000);
      const r = await pool.query(`
        SELECT c.*, s.name AS supplier_name, s.nit AS supplier_nit,
               (SELECT COUNT(*) FROM pos_purchase_items i WHERE i.purchase_id = c.id)::int AS line_count
        FROM pos_purchases c LEFT JOIN pos_suppliers s ON s.id = c.supplier_id
        ORDER BY c.purchase_number DESC LIMIT ${limit}`);
      res.json({
        success: true,
        purchases: r.rows.map(c => ({
          id: c.id, purchaseNumber: Number(c.purchase_number), supplierId: c.supplier_id, supplierName: c.supplier_name || '', supplierNit: c.supplier_nit || '',
          supplierInvoice: c.supplier_invoice || '', subtotal: Number(c.subtotal), taxTotal: Number(c.tax_total), total: Number(c.total),
          lineCount: c.line_count, notes: c.notes || '', operator: c.operator || '', paidFromShiftId: c.paid_from_shift_id || null,
          createdAt: c.created_at instanceof Date ? c.created_at.toISOString() : c.created_at,
        })),
      });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  app.get('/api/pos/purchases/:id', canManage, async (req, res) => {
    if (!isPostgresReady()) return noDb(res);
    try {
      const it = await pool.query('SELECT * FROM pos_purchase_items WHERE purchase_id = $1', [req.params.id]);
      res.json({
        success: true,
        items: it.rows.map(i => ({
          productId: i.product_id, sku: i.sku, name: i.name, quantity: Number(i.quantity), unitCost: Number(i.unit_cost), taxRate: Number(i.tax_rate),
          subtotal: Number(i.subtotal), tax: Number(i.tax), total: Number(i.total), previousAvgCost: Number(i.previous_avg_cost), newAvgCost: Number(i.new_avg_cost),
        })),
      });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  /** Recibir una compra: costo promedio + existencias + registro, todo o nada. */
  app.post('/api/pos/purchases', canManage, async (req, res) => {
    const supplierId = clean(req.body?.supplierId, 100);
    const rawLines: any[] = Array.isArray(req.body?.lines) ? req.body.lines : [];
    if (!supplierId) return res.status(400).json({ success: false, error: 'Elija el proveedor.' });
    if (!rawLines.length) return res.status(400).json({ success: false, error: 'La compra no tiene productos.' });
    if (rawLines.length > MAX_LINES) return res.status(400).json({ success: false, error: `Máximo ${MAX_LINES} líneas por compra.` });
    const seen = new Set<string>();
    for (const l of rawLines) {
      const e = validatePurchaseLine({ productId: String(l?.productId || ''), quantity: Number(l?.quantity), unitCost: Number(l?.unitCost), taxRate: 0 });
      if (e) return res.status(400).json({ success: false, error: e });
      if (seen.has(l.productId)) return res.status(400).json({ success: false, error: 'Un producto aparece repetido; agrúpelo en una sola línea.' });
      seen.add(l.productId);
    }
    if (!isPostgresReady()) return noDb(res);

    const supplierInvoice = clean(req.body?.supplierInvoice, 60);
    const warehouseId = clean(req.body?.warehouseId, 100) || DEFAULT_WAREHOUSE_ID;
    const payFromShiftId = clean(req.body?.payFromShiftId, 100) || null;
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const sup = await client.query('SELECT id, name FROM pos_suppliers WHERE id = $1', [supplierId]);
      if (!sup.rows.length) throw Object.assign(new Error('El proveedor no existe.'), { status: 400 });
      if (supplierInvoice) {
        const dup = await client.query('SELECT purchase_number FROM pos_purchases WHERE supplier_id = $1 AND supplier_invoice = $2', [supplierId, supplierInvoice]);
        if (dup.rows.length) throw Object.assign(new Error(`La factura ${supplierInvoice} de este proveedor ya se registró (compra #${dup.rows[0].purchase_number}).`), { status: 409 });
      }

      // Bloquea los productos para que dos compras simultáneas no calculen el promedio sobre el mismo saldo.
      const ids = rawLines.map(l => String(l.productId));
      const prods = await client.query(`
        SELECT p.id, p.sku, p.name, p.product_type, p.average_cost, COALESCE(t.rate, 0) AS tax_rate
        FROM pos_products p LEFT JOIN pos_taxes t ON t.id = p.tax_id WHERE p.id = ANY($1) ORDER BY p.id FOR UPDATE OF p`, [ids]);
      const byId = new Map(prods.rows.map(p => [p.id, p]));
      const lines: PurchaseLineInput[] = rawLines.map(l => {
        const p = byId.get(String(l.productId));
        if (!p) throw Object.assign(new Error(`El producto ${l.productId} no existe.`), { status: 400 });
        if (p.product_type !== 'stock') throw Object.assign(new Error(`${p.name} no maneja inventario.`), { status: 400 });
        // El IVA de la compra es el del producto, salvo que la factura indique otro.
        const taxRate = l.taxRate != null && l.taxRate !== '' ? Number(l.taxRate) : Number(p.tax_rate);
        return { productId: p.id, quantity: Number(l.quantity), unitCost: Number(l.unitCost), taxRate };
      });
      for (const l of lines) {
        const e = validatePurchaseLine(l);
        if (e) throw Object.assign(new Error(e), { status: 400 });
      }
      const totals = computePurchase(lines);

      const id = newId('pur');
      const ins = await client.query(`
        INSERT INTO pos_purchases (id, supplier_id, supplier_invoice, warehouse_id, subtotal, tax_total, total, notes, operator, paid_from_shift_id)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING purchase_number, created_at
      `, [id, supplierId, supplierInvoice || null, warehouseId, totals.subtotal, totals.tax, totals.total, clean(req.body?.notes, 255) || null, req.auth?.username || '', payFromShiftId]);
      const purchaseNumber = Number(ins.rows[0].purchase_number);

      const costChanges = [];
      for (const l of totals.lines) {
        const p = byId.get(l.productId);
        const stock = await client.query('SELECT COALESCE(SUM(quantity), 0) AS q FROM pos_stock_levels WHERE product_id = $1', [l.productId]);
        const prevAvg = Number(p.average_cost) || 0;
        const newAvg = weightedAverageCost(Number(stock.rows[0].q), prevAvg, l.quantity, l.unitCost);
        await client.query('UPDATE pos_products SET average_cost = $2, updated_at = NOW() WHERE id = $1', [l.productId, newAvg]);
        await recordStockMovement(client, {
          productId: l.productId, warehouseId, type: 'compra', quantity: l.quantity, unitCost: l.unitCost,
          refType: 'purchase', refId: id, notes: `Compra #${purchaseNumber} · ${sup.rows[0].name}${supplierInvoice ? ` · Fact. ${supplierInvoice}` : ''}`,
          operator: req.auth?.username || '', allowNegative: true,
        });
        await client.query(`
          INSERT INTO pos_purchase_items (id, purchase_id, product_id, sku, name, quantity, unit_cost, tax_rate, subtotal, tax, total, previous_avg_cost, new_avg_cost)
          VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)
        `, [newId('pi'), id, l.productId, p.sku, p.name, l.quantity, l.unitCost, l.taxRate, l.subtotal, l.tax, l.total, prevAvg, newAvg]);
        costChanges.push({ productId: l.productId, name: p.name, previousAvgCost: prevAvg, newAvgCost: newAvg });
      }
      await client.query(
        'INSERT INTO audit_logs (id, terminal_id, timestamp, action, details, operator) VALUES ($1,$2,NOW(),$3,$4,$5)',
        [newId('audit'), String(req.headers['x-terminal-id'] || ''), 'POS_PURCHASE_RECEIVED',
          JSON.stringify({ purchaseId: id, purchaseNumber, supplier: sup.rows[0].name, supplierInvoice, total: totals.total, paidFromShiftId: payFromShiftId, costChanges }), req.auth?.username || ''],
      );
      await client.query('COMMIT');
      res.json({ success: true, purchase: { id, purchaseNumber, supplierName: sup.rows[0].name, supplierInvoice, subtotal: totals.subtotal, taxTotal: totals.tax, total: totals.total, paidFromShiftId: payFromShiftId }, costChanges });
    } catch (err: any) {
      await client.query('ROLLBACK').catch(() => {});
      res.status(err.status || 500).json({ success: false, error: err.message });
    } finally {
      client.release();
    }
  });
}
