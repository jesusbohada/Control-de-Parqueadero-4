/**
 * Rutas del POS de tienda — catálogo (Fase 4.1). Se registran desde startServer() en server.ts.
 * Leer el catálogo: canSellProducts o canManageProducts. Modificarlo: canManageProducts.
 * El catálogo requiere PostgreSQL: sin base no se guarda nada en memoria (503).
 */
import express from 'express';
import crypto from 'node:crypto';
import pool, { isPostgresReady } from '../../src/db.ts';
import { requirePermission } from '../auth.ts';
import { normalizeProductInput, normalizeBarcode, PosProduct } from '../../src/services/pos/catalog.ts';

const canRead = requirePermission('canSellProducts', 'canManageProducts');
const canManage = requirePermission('canManageProducts');
const MAX_IMPORT = 5000;

const newId = (prefix: string) => `${prefix}-${crypto.randomUUID()}`;

function noDb(res: express.Response) {
  return res.status(503).json({ success: false, error: 'La base de datos no está disponible. El catálogo de productos requiere PostgreSQL.' });
}

function rowToProduct(r: any, codes: any[] = []): PosProduct {
  return {
    id: r.id,
    sku: r.sku,
    name: r.name,
    categoryId: r.category_id,
    brand: r.brand || '',
    unit: r.unit,
    productType: r.product_type,
    taxId: r.tax_id,
    salePrice: Number(r.sale_price) || 0,
    averageCost: Number(r.average_cost) || 0,
    minStock: Number(r.min_stock) || 0,
    tracksLots: Boolean(r.tracks_lots),
    isActive: r.is_active !== false,
    barcodes: codes.map(c => ({ barcode: c.barcode, packFactor: Number(c.pack_factor) || 1 })),
  };
}

async function loadBarcodes(ids: string[]) {
  const map = new Map<string, any[]>();
  if (!ids.length) return map;
  const res = await pool.query('SELECT barcode, product_id, pack_factor FROM pos_product_barcodes WHERE product_id = ANY($1)', [ids]);
  for (const r of res.rows) {
    if (!map.has(r.product_id)) map.set(r.product_id, []);
    map.get(r.product_id)!.push(r);
  }
  return map;
}

async function audit(client: any, req: express.Request, action: string, details: Record<string, any>) {
  await client.query(
    'INSERT INTO audit_logs (id, terminal_id, timestamp, action, details, operator) VALUES ($1, $2, NOW(), $3, $4, $5)',
    [newId('audit'), String(req.headers['x-terminal-id'] || ''), action, JSON.stringify(details), req.auth?.username || ''],
  );
}

/** Inserta o actualiza un producto y sus códigos dentro de una transacción abierta. */
async function upsertProduct(client: any, p: PosProduct, req: express.Request) {
  const prev = await client.query('SELECT sale_price, average_cost FROM pos_products WHERE id = $1', [p.id]);
  const skuOwner = await client.query('SELECT id FROM pos_products WHERE sku = $1 AND id <> $2', [p.sku, p.id]);
  if (skuOwner.rows.length) throw Object.assign(new Error(`El SKU ${p.sku} ya pertenece a otro producto.`), { status: 409 });
  if (p.barcodes.length) {
    const taken = await client.query(
      'SELECT barcode FROM pos_product_barcodes WHERE barcode = ANY($1) AND product_id <> $2',
      [p.barcodes.map(b => b.barcode), p.id],
    );
    if (taken.rows.length) throw Object.assign(new Error(`El código de barras ${taken.rows[0].barcode} ya está asignado a otro producto.`), { status: 409 });
  }

  await client.query(`
    INSERT INTO pos_products (id, sku, name, category_id, brand, unit, product_type, tax_id, sale_price, average_cost, min_stock, tracks_lots, is_active, updated_at)
    VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,NOW())
    ON CONFLICT (id) DO UPDATE SET sku=EXCLUDED.sku, name=EXCLUDED.name, category_id=EXCLUDED.category_id, brand=EXCLUDED.brand,
      unit=EXCLUDED.unit, product_type=EXCLUDED.product_type, tax_id=EXCLUDED.tax_id, sale_price=EXCLUDED.sale_price,
      average_cost=EXCLUDED.average_cost, min_stock=EXCLUDED.min_stock, tracks_lots=EXCLUDED.tracks_lots,
      is_active=EXCLUDED.is_active, updated_at=NOW()
  `, [p.id, p.sku, p.name, p.categoryId, p.brand, p.unit, p.productType, p.taxId, p.salePrice, p.averageCost, p.minStock, p.tracksLots, p.isActive]);

  await client.query('DELETE FROM pos_product_barcodes WHERE product_id = $1', [p.id]);
  for (const b of p.barcodes) {
    await client.query('INSERT INTO pos_product_barcodes (barcode, product_id, pack_factor) VALUES ($1,$2,$3)', [b.barcode, p.id, b.packFactor]);
  }

  const before = prev.rows[0];
  if (!before) {
    await audit(client, req, 'POS_PRODUCT_CREATED', { productId: p.id, sku: p.sku, name: p.name, salePrice: p.salePrice });
  } else if (Number(before.sale_price) !== p.salePrice || Number(before.average_cost) !== p.averageCost) {
    await audit(client, req, 'POS_PRODUCT_PRICE_CHANGED', {
      productId: p.id, sku: p.sku,
      salePrice: { from: Number(before.sale_price), to: p.salePrice },
      averageCost: { from: Number(before.average_cost), to: p.averageCost },
    });
  }
}

async function knownTaxIds(): Promise<string[]> {
  const res = await pool.query('SELECT id FROM pos_taxes');
  return res.rows.map(r => r.id);
}

export function registerProductRoutes(app: express.Express) {
  // ---------------- Impuestos ----------------
  app.get('/api/pos/taxes', canRead, async (_req, res) => {
    if (!isPostgresReady()) return noDb(res);
    try {
      const r = await pool.query('SELECT * FROM pos_taxes ORDER BY kind, rate');
      res.json({ success: true, taxes: r.rows.map(t => ({ id: t.id, name: t.name, kind: t.kind, rate: Number(t.rate), pucAccount: t.puc_account || '', isActive: t.is_active })) });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  // ---------------- Categorías ----------------
  app.get('/api/pos/categories', canRead, async (_req, res) => {
    if (!isPostgresReady()) return noDb(res);
    try {
      const r = await pool.query('SELECT * FROM pos_categories ORDER BY name');
      res.json({ success: true, categories: r.rows.map(c => ({ id: c.id, name: c.name, parentId: c.parent_id, isActive: c.is_active })) });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  app.post('/api/pos/categories', canManage, async (req, res) => {
    const name = String(req.body?.name || '').trim().slice(0, 150);
    if (!name) return res.status(400).json({ success: false, error: 'El nombre de la categoría es obligatorio.' });
    if (!isPostgresReady()) return noDb(res);
    try {
      const id = String(req.body?.id || '').trim() || newId('cat');
      await pool.query(`
        INSERT INTO pos_categories (id, name, parent_id, is_active) VALUES ($1,$2,$3,$4)
        ON CONFLICT (id) DO UPDATE SET name=EXCLUDED.name, parent_id=EXCLUDED.parent_id, is_active=EXCLUDED.is_active
      `, [id, name, req.body?.parentId || null, req.body?.isActive !== false]);
      res.json({ success: true, category: { id, name, parentId: req.body?.parentId || null, isActive: req.body?.isActive !== false } });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  // ---------------- Productos ----------------
  app.get('/api/pos/products', canRead, async (req, res) => {
    if (!isPostgresReady()) return noDb(res);
    try {
      const q = String(req.query.q || '').trim();
      const includeInactive = req.query.includeInactive === '1';
      const params: any[] = [];
      const where: string[] = [];
      if (!includeInactive) where.push('p.is_active = TRUE');
      if (q) {
        params.push(`%${q.toLowerCase()}%`, normalizeBarcode(q));
        where.push(`(LOWER(p.name) LIKE $${params.length - 1} OR LOWER(p.sku) LIKE $${params.length - 1} OR EXISTS (SELECT 1 FROM pos_product_barcodes b WHERE b.product_id = p.id AND b.barcode = $${params.length}))`);
      }
      const limit = Math.min(Math.max(Number(req.query.limit) || 500, 1), 5000);
      const r = await pool.query(
        `SELECT p.* FROM pos_products p ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY p.name LIMIT ${limit}`,
        params,
      );
      const codes = await loadBarcodes(r.rows.map(x => x.id));
      res.json({ success: true, products: r.rows.map(x => rowToProduct(x, codes.get(x.id))) });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  app.get('/api/pos/products/by-barcode/:code', canRead, async (req, res) => {
    const code = normalizeBarcode(req.params.code);
    if (!code) return res.status(400).json({ success: false, error: 'Código vacío.' });
    if (!isPostgresReady()) return noDb(res);
    try {
      const r = await pool.query(`
        SELECT p.*, b.pack_factor AS scanned_factor FROM pos_product_barcodes b
        JOIN pos_products p ON p.id = b.product_id WHERE b.barcode = $1
        UNION ALL
        SELECT p.*, 1 AS scanned_factor FROM pos_products p WHERE UPPER(p.sku) = $1
        LIMIT 1
      `, [code]);
      if (!r.rows.length) return res.status(404).json({ success: false, error: `No hay ningún producto con el código ${code}.` });
      const row = r.rows[0];
      const codes = await loadBarcodes([row.id]);
      res.json({ success: true, product: rowToProduct(row, codes.get(row.id)), packFactor: Number(row.scanned_factor) || 1 });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  app.post('/api/pos/products', canManage, async (req, res) => {
    const first = normalizeProductInput(req.body);
    if (!first.ok) return res.status(400).json({ success: false, error: first.errors.join(' '), errors: first.errors });
    if (!isPostgresReady()) return noDb(res);
    const checked = normalizeProductInput(req.body, { knownTaxIds: await knownTaxIds(), newId: () => newId('prod') });
    if (!checked.ok) return res.status(400).json({ success: false, error: checked.errors.join(' '), errors: checked.errors });
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await upsertProduct(client, checked.value!, req);
      await client.query('COMMIT');
      res.json({ success: true, product: checked.value });
    } catch (err: any) {
      await client.query('ROLLBACK').catch(() => {});
      res.status(err.status || 500).json({ success: false, error: err.message });
    } finally {
      client.release();
    }
  });

  /**
   * Importación masiva (filas ya leídas del CSV en la pantalla). Todo o nada:
   * si alguna fila es inválida no se guarda ninguna y se devuelven los errores por línea.
   * Si una fila trae un SKU existente, se actualiza ese producto.
   */
  app.post('/api/pos/products/import', canManage, async (req, res) => {
    const rows: any[] = Array.isArray(req.body?.rows) ? req.body.rows : [];
    if (!rows.length) return res.status(400).json({ success: false, error: 'No hay filas para importar.' });
    if (rows.length > MAX_IMPORT) return res.status(400).json({ success: false, error: `Máximo ${MAX_IMPORT} productos por importación.` });
    if (!isPostgresReady()) return noDb(res);
    const client = await pool.connect();
    try {
      const taxIds = await knownTaxIds();
      const cats = await client.query('SELECT id, name FROM pos_categories');
      const catByName = new Map<string, string>(cats.rows.map(c => [String(c.name).toLowerCase(), c.id]));
      const existing = await client.query('SELECT id, sku FROM pos_products');
      const idBySku = new Map<string, string>(existing.rows.map(p => [String(p.sku).toUpperCase(), p.id]));

      const errors: string[] = [];
      const products: PosProduct[] = [];
      const newCats = new Map<string, string>();
      const skus = new Set<string>();
      for (const row of rows) {
        const data = { ...(row?.data || {}) };
        const line = Number(row?.line) || 0;
        const catName = String(data.categoryName || '').trim();
        if (catName) {
          const key = catName.toLowerCase();
          let catId = catByName.get(key) || newCats.get(key);
          if (!catId) { catId = newId('cat'); newCats.set(key, catId); }
          data.categoryId = catId;
        }
        const sku = String(data.sku || '').trim().toUpperCase();
        if (sku && idBySku.has(sku)) data.id = idBySku.get(sku);
        const r = normalizeProductInput(data, { knownTaxIds: taxIds, newId: () => newId('prod') });
        if (!r.ok) { errors.push(`Línea ${line}: ${r.errors.join(' ')}`); continue; }
        if (skus.has(r.value!.sku)) { errors.push(`Línea ${line}: el SKU ${r.value!.sku} está repetido en el archivo.`); continue; }
        skus.add(r.value!.sku);
        products.push(r.value!);
      }
      if (errors.length) return res.status(400).json({ success: false, error: `${errors.length} fila(s) con errores; no se importó nada.`, errors: errors.slice(0, 200) });

      await client.query('BEGIN');
      for (const [key, id] of newCats) {
        const original = rows.find(r => String(r?.data?.categoryName || '').trim().toLowerCase() === key)?.data.categoryName.trim();
        await client.query('INSERT INTO pos_categories (id, name) VALUES ($1,$2)', [id, original]);
      }
      for (const p of products) await upsertProduct(client, p, req);
      await audit(client, req, 'POS_PRODUCTS_IMPORTED', { count: products.length, newCategories: newCats.size });
      await client.query('COMMIT');
      res.json({ success: true, imported: products.length, newCategories: newCats.size });
    } catch (err: any) {
      await client.query('ROLLBACK').catch(() => {});
      res.status(err.status || 500).json({ success: false, error: err.message });
    } finally {
      client.release();
    }
  });
}
