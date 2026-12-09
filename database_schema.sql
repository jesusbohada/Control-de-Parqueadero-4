-- ==============================================================================
-- WOLFZONE POS - DATABASE SCHEMA DEFINITION (PostgreSQL)
-- File: database_schema.sql
-- ==============================================================================

-- 1. Tabla de Plazas / Cajones de Estacionamiento (spots)
CREATE TABLE IF NOT EXISTS spots (
    id VARCHAR(100) PRIMARY KEY,
    code VARCHAR(50) NOT NULL UNIQUE,
    type VARCHAR(50) NOT NULL,
    status VARCHAR(50) NOT NULL DEFAULT 'available',
    rate_per_hour NUMERIC(12, 2) DEFAULT 0,
    current_ticket_id VARCHAR(100),
    details JSONB DEFAULT '{}'::jsonb
);

CREATE INDEX IF NOT EXISTS idx_spots_status ON spots(status);
CREATE INDEX IF NOT EXISTS idx_spots_type ON spots(type);

-- 2. Tabla de Tickets Activos (active_tickets)
CREATE TABLE IF NOT EXISTS active_tickets (
    id VARCHAR(100) PRIMARY KEY,
    ticket_number VARCHAR(100) NOT NULL UNIQUE,
    plate VARCHAR(50) NOT NULL,
    vehicle_type VARCHAR(50) NOT NULL,
    spot_code VARCHAR(50),
    entry_time TIMESTAMPTZ NOT NULL,
    terminal_id VARCHAR(100),
    operator VARCHAR(100),
    details JSONB DEFAULT '{}'::jsonb
);

CREATE INDEX IF NOT EXISTS idx_active_tickets_plate ON active_tickets(plate);
CREATE INDEX IF NOT EXISTS idx_active_tickets_spot ON active_tickets(spot_code);

-- 3. Tabla de Tickets Pagados / Facturación Histórica (paid_tickets)
CREATE TABLE IF NOT EXISTS paid_tickets (
    id VARCHAR(100) PRIMARY KEY,
    ticket_number VARCHAR(100) NOT NULL,
    plate VARCHAR(50) NOT NULL,
    vehicle_type VARCHAR(50) NOT NULL,
    spot_code VARCHAR(50),
    entry_time TIMESTAMPTZ NOT NULL,
    paid_at TIMESTAMPTZ NOT NULL,
    total NUMERIC(12, 2) NOT NULL DEFAULT 0,
    payment_method VARCHAR(50) NOT NULL,
    terminal_id VARCHAR(100),
    operator VARCHAR(100),
    details JSONB DEFAULT '{}'::jsonb
);

CREATE INDEX IF NOT EXISTS idx_paid_tickets_plate ON paid_tickets(plate);
CREATE INDEX IF NOT EXISTS idx_paid_tickets_paid_at ON paid_tickets(paid_at);
CREATE INDEX IF NOT EXISTS idx_paid_tickets_method ON paid_tickets(payment_method);

-- 4. Tabla de Turnos y Arqueos de Caja (cash_shifts)
CREATE TABLE IF NOT EXISTS cash_shifts (
    id VARCHAR(100) PRIMARY KEY,
    terminal_id VARCHAR(100) NOT NULL,
    operator VARCHAR(100) NOT NULL,
    status VARCHAR(50) NOT NULL DEFAULT 'open',
    start_time TIMESTAMPTZ NOT NULL,
    end_time TIMESTAMPTZ,
    initial_cash NUMERIC(12, 2) DEFAULT 0,
    final_cash NUMERIC(12, 2) DEFAULT 0,
    total_collected NUMERIC(12, 2) DEFAULT 0,
    details JSONB DEFAULT '{}'::jsonb
);

CREATE INDEX IF NOT EXISTS idx_cash_shifts_status ON cash_shifts(status);
CREATE INDEX IF NOT EXISTS idx_cash_shifts_terminal ON cash_shifts(terminal_id);

-- 5. Tabla de Configuraciones del Sistema POS (configs)
CREATE TABLE IF NOT EXISTS configs (
    key VARCHAR(100) PRIMARY KEY,
    value JSONB NOT NULL
);

-- 6. Tabla de Usuarios, Roles y Accesos (users)
CREATE TABLE IF NOT EXISTS users (
    id VARCHAR(100) PRIMARY KEY,
    username VARCHAR(100) NOT NULL UNIQUE,
    role VARCHAR(50) NOT NULL,
    name VARCHAR(150),
    pin TEXT, -- hash scrypt (scrypt$salt$hash)
    permissions JSONB DEFAULT '{}'::jsonb,
    is_active BOOLEAN DEFAULT TRUE,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

ALTER TABLE users ADD COLUMN IF NOT EXISTS is_active BOOLEAN DEFAULT TRUE;

CREATE INDEX IF NOT EXISTS idx_users_username ON users(username);

-- 7. Tabla de Registro de Auditoría y Trazabilidad (audit_logs)
CREATE TABLE IF NOT EXISTS audit_logs (
    id VARCHAR(100) PRIMARY KEY,
    terminal_id VARCHAR(100),
    timestamp TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    action VARCHAR(100) NOT NULL,
    details JSONB DEFAULT '{}'::jsonb,
    operator VARCHAR(100)
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_timestamp ON audit_logs(timestamp);
CREATE INDEX IF NOT EXISTS idx_audit_logs_action ON audit_logs(action);

-- POS de tienda (Fase 4.1): catálogo de productos
CREATE TABLE IF NOT EXISTS pos_taxes (
    id VARCHAR(100) PRIMARY KEY,
    name VARCHAR(100) NOT NULL,
    kind VARCHAR(20) NOT NULL DEFAULT 'IVA',
    rate NUMERIC(6,3) NOT NULL DEFAULT 0,
    puc_account VARCHAR(20),
    is_active BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE IF NOT EXISTS pos_categories (
    id VARCHAR(100) PRIMARY KEY,
    name VARCHAR(150) NOT NULL,
    parent_id VARCHAR(100),
    is_active BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE IF NOT EXISTS pos_products (
    id VARCHAR(100) PRIMARY KEY,
    sku VARCHAR(60) NOT NULL UNIQUE,
    name VARCHAR(255) NOT NULL,
    category_id VARCHAR(100),
    brand VARCHAR(120),
    unit VARCHAR(20) NOT NULL DEFAULT 'UND',
    product_type VARCHAR(20) NOT NULL DEFAULT 'stock',
    tax_id VARCHAR(100),
    sale_price NUMERIC(14,2) NOT NULL DEFAULT 0,
    average_cost NUMERIC(14,4) NOT NULL DEFAULT 0,
    min_stock NUMERIC(14,3) NOT NULL DEFAULT 0,
    tracks_lots BOOLEAN NOT NULL DEFAULT FALSE,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_pos_products_name ON pos_products(LOWER(name));
CREATE INDEX IF NOT EXISTS idx_pos_products_category ON pos_products(category_id);

CREATE TABLE IF NOT EXISTS pos_product_barcodes (
    barcode VARCHAR(64) PRIMARY KEY,
    product_id VARCHAR(100) NOT NULL REFERENCES pos_products(id) ON DELETE CASCADE,
    pack_factor NUMERIC(12,3) NOT NULL DEFAULT 1
);
CREATE INDEX IF NOT EXISTS idx_pos_barcodes_product ON pos_product_barcodes(product_id);

CREATE TABLE IF NOT EXISTS pos_warehouses (
    id VARCHAR(100) PRIMARY KEY,
    branch_id VARCHAR(100),
    name VARCHAR(150) NOT NULL,
    is_default BOOLEAN NOT NULL DEFAULT FALSE,
    is_active BOOLEAN NOT NULL DEFAULT TRUE
);

INSERT INTO pos_taxes (id, name, kind, rate) VALUES
    ('iva-0', 'Excluido / IVA 0%', 'IVA', 0),
    ('iva-5', 'IVA 5%', 'IVA', 5),
    ('iva-19', 'IVA 19%', 'IVA', 19),
    ('inc-8', 'Impoconsumo 8%', 'INC', 8)
ON CONFLICT (id) DO NOTHING;
INSERT INTO pos_warehouses (id, name, is_default) VALUES ('bodega-principal', 'Bodega principal', TRUE)
ON CONFLICT (id) DO NOTHING;

-- POS de tienda (Fase 4.2): ventas de mostrador
CREATE SEQUENCE IF NOT EXISTS pos_sale_number_seq START 1;
CREATE TABLE IF NOT EXISTS pos_sales (
    id VARCHAR(100) PRIMARY KEY,
    sale_number BIGINT NOT NULL UNIQUE DEFAULT nextval('pos_sale_number_seq'),
    shift_id VARCHAR(100),
    terminal_id VARCHAR(100),
    operator VARCHAR(100),
    customer_id VARCHAR(100),
    gross_total NUMERIC(14,2) NOT NULL DEFAULT 0,
    discount_total NUMERIC(14,2) NOT NULL DEFAULT 0,
    base_total NUMERIC(14,2) NOT NULL DEFAULT 0,
    tax_total NUMERIC(14,2) NOT NULL DEFAULT 0,
    total NUMERIC(14,2) NOT NULL DEFAULT 0,
    paid_total NUMERIC(14,2) NOT NULL DEFAULT 0,
    change_amount NUMERIC(14,2) NOT NULL DEFAULT 0,
    status VARCHAR(20) NOT NULL DEFAULT 'completed',
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    details JSONB DEFAULT '{}'::jsonb
);
CREATE INDEX IF NOT EXISTS idx_pos_sales_shift ON pos_sales(shift_id);
CREATE INDEX IF NOT EXISTS idx_pos_sales_created ON pos_sales(created_at);

CREATE TABLE IF NOT EXISTS pos_sale_items (
    id VARCHAR(100) PRIMARY KEY,
    sale_id VARCHAR(100) NOT NULL REFERENCES pos_sales(id) ON DELETE CASCADE,
    product_id VARCHAR(100) NOT NULL,
    sku VARCHAR(60) NOT NULL,
    name VARCHAR(255) NOT NULL,
    quantity NUMERIC(14,3) NOT NULL,
    unit_price NUMERIC(14,2) NOT NULL,
    discount NUMERIC(14,2) NOT NULL DEFAULT 0,
    tax_id VARCHAR(100),
    tax_rate NUMERIC(6,3) NOT NULL DEFAULT 0,
    base NUMERIC(14,2) NOT NULL,
    tax NUMERIC(14,2) NOT NULL,
    total NUMERIC(14,2) NOT NULL,
    unit_cost NUMERIC(14,4) NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_pos_sale_items_sale ON pos_sale_items(sale_id);
CREATE INDEX IF NOT EXISTS idx_pos_sale_items_product ON pos_sale_items(product_id);

CREATE TABLE IF NOT EXISTS pos_sale_payments (
    id VARCHAR(100) PRIMARY KEY,
    sale_id VARCHAR(100) NOT NULL REFERENCES pos_sales(id) ON DELETE CASCADE,
    method VARCHAR(50) NOT NULL,
    amount NUMERIC(14,2) NOT NULL,
    reference VARCHAR(120)
);
CREATE INDEX IF NOT EXISTS idx_pos_sale_payments_sale ON pos_sale_payments(sale_id);

-- POS de tienda (Fase 4.3): libro de movimientos de inventario (única fuente de las existencias)
CREATE TABLE IF NOT EXISTS pos_stock_levels (
    product_id VARCHAR(100) NOT NULL,
    warehouse_id VARCHAR(100) NOT NULL,
    quantity NUMERIC(14,3) NOT NULL DEFAULT 0,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (product_id, warehouse_id)
);

CREATE TABLE IF NOT EXISTS pos_stock_movements (
    id VARCHAR(100) PRIMARY KEY,
    product_id VARCHAR(100) NOT NULL,
    warehouse_id VARCHAR(100) NOT NULL,
    movement_type VARCHAR(30) NOT NULL,
    quantity NUMERIC(14,3) NOT NULL,
    balance_after NUMERIC(14,3) NOT NULL,
    unit_cost NUMERIC(14,4) NOT NULL DEFAULT 0,
    ref_type VARCHAR(30),
    ref_id VARCHAR(100),
    notes VARCHAR(255),
    operator VARCHAR(100),
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_pos_stock_mov_product ON pos_stock_movements(product_id, created_at);
CREATE INDEX IF NOT EXISTS idx_pos_stock_mov_ref ON pos_stock_movements(ref_type, ref_id);

-- POS de tienda (Fase 4.4): proveedores y compras
CREATE TABLE IF NOT EXISTS pos_suppliers (
    id VARCHAR(100) PRIMARY KEY,
    nit VARCHAR(30),
    name VARCHAR(200) NOT NULL,
    contact VARCHAR(150),
    phone VARCHAR(50),
    email VARCHAR(150),
    address VARCHAR(255),
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_pos_suppliers_nit ON pos_suppliers(nit) WHERE nit IS NOT NULL AND nit <> '';

CREATE SEQUENCE IF NOT EXISTS pos_purchase_number_seq START 1;
CREATE TABLE IF NOT EXISTS pos_purchases (
    id VARCHAR(100) PRIMARY KEY,
    purchase_number BIGINT NOT NULL UNIQUE DEFAULT nextval('pos_purchase_number_seq'),
    supplier_id VARCHAR(100) NOT NULL,
    supplier_invoice VARCHAR(60),
    warehouse_id VARCHAR(100) NOT NULL,
    subtotal NUMERIC(14,2) NOT NULL DEFAULT 0,
    tax_total NUMERIC(14,2) NOT NULL DEFAULT 0,
    total NUMERIC(14,2) NOT NULL DEFAULT 0,
    status VARCHAR(20) NOT NULL DEFAULT 'received',
    notes VARCHAR(255),
    operator VARCHAR(100),
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_pos_purchases_supplier ON pos_purchases(supplier_id);
CREATE UNIQUE INDEX IF NOT EXISTS idx_pos_purchases_supplier_invoice ON pos_purchases(supplier_id, supplier_invoice) WHERE supplier_invoice IS NOT NULL AND supplier_invoice <> '';
-- Fase 4.8: turno de caja del que salió el pago en efectivo (NULL = pagada por fuera de la caja).
ALTER TABLE pos_purchases ADD COLUMN IF NOT EXISTS paid_from_shift_id VARCHAR(100);

CREATE TABLE IF NOT EXISTS pos_purchase_items (
    id VARCHAR(100) PRIMARY KEY,
    purchase_id VARCHAR(100) NOT NULL REFERENCES pos_purchases(id) ON DELETE CASCADE,
    product_id VARCHAR(100) NOT NULL,
    sku VARCHAR(60) NOT NULL,
    name VARCHAR(255) NOT NULL,
    quantity NUMERIC(14,3) NOT NULL,
    unit_cost NUMERIC(14,4) NOT NULL,
    tax_rate NUMERIC(6,3) NOT NULL DEFAULT 0,
    subtotal NUMERIC(14,2) NOT NULL,
    tax NUMERIC(14,2) NOT NULL,
    total NUMERIC(14,2) NOT NULL,
    previous_avg_cost NUMERIC(14,4) NOT NULL DEFAULT 0,
    new_avg_cost NUMERIC(14,4) NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_pos_purchase_items_purchase ON pos_purchase_items(purchase_id);
