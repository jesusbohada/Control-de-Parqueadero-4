# Diseño — POS de productos e inventario (WolfZone)

_Fecha: 2026-12-07 · Estado: propuesta para aprobar · Alcance decidido por Claude a pedido del usuario ("procede como creas que sea lo mejor")._

## 1. Intención

Hoy WolfZone solo cobra tickets de parqueadero. Además va a **vender productos**, dentro de la **misma aplicación**, con todos los módulos de inventario de una tienda. La meta es un POS de tienda completo que conviva con el parqueadero sin estorbarle.

Lo que ya existe y se reutiliza:
- **Turnos y caja** (`server/routes/shifts.ts`, `CashShiftModal`): las ventas de productos entran al mismo turno y al mismo cierre. Una sola caja que cuadrar.
- **DIAN** (`server/routes/dian.ts`): CUFE, simulador y proveedor tecnológico (Factus, Dataico). Se extiende para facturar productos.
- **Medios de pago, impresión térmica, RBAC y auditoría.**
- **Multi-sede con Central**: el registro de sync ya prevé el dominio `inventory_and_sales` (`src/services/syncDomainRegistry.ts`).

Hoy **no existe** ningún modelo de producto ni de inventario.

## 2. Metas, no-metas y anti-metas

**Metas**
- Catálogo con código de barras, categorías, impuestos (IVA 0/5/19 % e INC 8 %), unidad y precio.
- Venta de mostrador rápida: escáner, búsqueda, carrito, descuentos, pago mixto y vueltas.
- Inventario confiable: existencias por bodega/sede, kardex, ajustes, conteos físicos, traslados y alertas de mínimo.
- Compras y proveedores, con costo promedio ponderado.
- Documento equivalente POS electrónico o factura electrónica DIAN, clientes, devoluciones y notas crédito.
- Reportes: ventas por producto, márgenes y valorización de inventario. Integración con la contabilidad PUC existente.

**No-metas (por ahora)**
- Tienda en línea, domicilios, nómina y CRM de fidelización.
- Variantes complejas (talla × color). Se cubren con productos separados o presentaciones.

**Anti-metas (sería un fracaso aunque "funcione")**
- Que el cobro de parqueadero se vuelva más lento o cambie.
- Existencias editables a mano. Solo cambian por **movimientos** auditados.
- Totales que no cuadren entre pantalla, ticket impreso, DIAN y cierre de caja.
- Dinero calculado con decimales flotantes.

## 3. Restricciones

- Reglas de `AGENTS.md`:
  - Rutas nuevas en `server/routes/`.
  - Todo `/api` con sesión y `requirePermission`.
  - No tocar `data/`, `backups/`, `global-config.json` ni `.env`.
  - `npm run verify` en verde.
  - Probar solo contra bases de prueba, nunca contra `wolfzonepos_db`.
- Dinero y migraciones de BD llevan esmero alto: pruebas automáticas de totales, impuestos y costos antes de integrar.
- `src/App.tsx` ya tiene ~5.9k líneas. El POS vive en sus propios componentes (`src/components/pos/`) y solo se engancha a `App.tsx` como una vista nueva.
- Debe funcionar sin internet en la sede. La DIAN se transmite cuando hay conexión, como ya hace el módulo actual.

## 4. Enfoques considerados

| Enfoque | Ventaja | Problema |
|---|---|---|
| A. Guardar el catálogo en `configs` (JSONB), como las tarifas | Rápido de empezar | Sin consultas ni índices por código de barras; el stock concurrente entre cajas se corrompe; no escala a miles de productos |
| **B. Tablas relacionales propias + libro de movimientos (elegido)** | Existencias exactas y auditables (kardex); búsqueda rápida; reportes con SQL; sync por registro | Más trabajo inicial (migración y rutas) |
| C. Integrar un POS externo (Odoo, Siigo, Alegra) | Funcionalidad hecha | Dos sistemas y dos cajas; depende de internet; rompe la meta de "una sola app" |

**Elegido: B**, porque es el único que cumple "existencias solo por movimientos" y "una sola caja".

## 5. Diseño

### 5.1 Datos (PostgreSQL, tablas nuevas)

| Tabla | Contenido |
|---|---|
| `product_categories` | id, nombre, padre (árbol), activo |
| `products` | id, sku, nombre, categoría, marca, unidad, tipo (`stock` / `servicio` / `combo`), impuesto, precio de venta, costo promedio, stock mínimo, activo, maneja lotes |
| `product_barcodes` | varios códigos por producto (presentaciones con factor, ej. caja ×12) |
| `taxes` | IVA/INC con tarifa y cuenta PUC |
| `warehouses` | bodegas por sede (`branch_id`) |
| `stock_movements` | **libro**: producto, bodega, tipo (`compra` / `venta` / `devolucion` / `ajuste` / `traslado_out` / `traslado_in` / `conteo`), cantidad (+/−), costo unitario, documento origen, usuario, fecha |
| `stock_levels` | existencia actual por producto y bodega. Se actualiza **en la misma transacción** que cada movimiento; se puede reconstruir desde el libro |
| `suppliers`, `purchases`, `purchase_items` | proveedores y compras (recepción → movimientos de entrada y costo promedio) |
| `customers` | NIT/CC, tipo de documento, nombre, correo, responsabilidad fiscal (para DIAN). "Consumidor final" por defecto |
| `sales`, `sale_items`, `sale_payments` | venta: turno, terminal, cajero, cliente, subtotal, impuestos, descuento, total, estado, numeración, CUFE/CUDE. Ítems con precio, impuesto y costo del momento |
| `sale_returns` | devoluciones / notas crédito ligadas a la venta |

Los montos se guardan como `NUMERIC(14,2)` en la BD y se calculan en **centavos enteros** en TypeScript.

### 5.2 Lógica pura y probada

En `src/services/pos/`, sin React ni BD, para poder probarla:
- `totals.ts`: líneas, descuentos, base gravable e impuestos por tarifa, redondeo al peso.
- `costing.ts`: costo promedio ponderado.
- `stock.ts`: validación de movimientos (venta sin existencias: según configuración, bloquear o permitir con alerta).

Las pruebas van en `tests/pos*.test.ts`. El servidor **recalcula** los totales; nunca confía en los del navegador.

### 5.3 Servidor

- Módulos nuevos: `server/routes/products.ts`, `inventory.ts`, `purchases.ts` y `sales.ts`.
- Una venta se confirma en **una transacción**: venta + ítems + pagos + movimientos + existencias + suma al turno abierto. Si algo falla, no queda nada a medias.
- Permisos nuevos en `UserPermissions`: `canSellProducts`, `canManageProducts`, `canAdjustInventory`, `canManagePurchases`, `canApplyDiscounts` (con tope %), `canVoidSales`.
- Auditoría de: cambios de precio, ajustes, anulaciones y descuentos.

### 5.4 Interfaz

Vistas nuevas en `src/components/pos/`, con el estilo "Taquilla Clara" (`docs/GUIA_ESTILO.md`):
- **Vender**: escáner siempre enfocado, búsqueda, carrito grande, teclas rápidas y cobro con los medios de pago existentes. Ticket térmico propio.
- **Productos**: lista, ficha, importar desde Excel/CSV, etiquetas con código de barras.
- **Inventario**: existencias, kardex por producto, ajustes, conteo físico, traslados y alertas de mínimo.
- **Compras**: proveedores, órdenes y recepción.
- **Reportes**: ventas, márgenes, más vendidos y valorización.

Esbozo de la pantalla de venta:

```
┌ Vender ─────────────────────────────── Turno #42 · Caja 1 ┐
│ [ Escanee o busque producto…                         ]    │
│ ┌──────────────────────────────┐ ┌──────────────────────┐ │
│ │ Agua 600 ml   2 × 2.500  5.000│ │ Subtotal     12.605  │ │
│ │ Chocolatina   1 × 3.000  3.000│ │ IVA 19 %      2.395  │ │
│ │ …                             │ │ TOTAL        15.000  │ │
│ └──────────────────────────────┘ │ [ Cobrar  F12 ]      │ │
│ Cliente: Consumidor final  [cambiar]   Desc. [ % ]       │ │
└───────────────────────────────────────────────────────────┘
```

El cierre de caja muestra **parqueo** y **tienda** por separado y el total combinado.

### 5.5 DIAN

- Por defecto, documento equivalente POS electrónico. Factura electrónica cuando el cliente la pida con NIT.
- Se reutiliza el flujo de `server/routes/dian.ts`, extendido con ítems e impuestos por línea.
- Numeración y resolución propias del POS, configurables.
- Devoluciones mediante nota crédito.

### 5.6 Multi-sede

- El Central es dueño del **catálogo y los precios** (sync central → sede, dominio `inventory_and_sales`). Cada sede puede tener precio local si se habilita.
- Existencias y ventas son **de cada sede** y suben al Central (sede → central) para reportes consolidados.
- Los traslados entre sedes son dos movimientos: salida en origen y entrada al confirmar el destino.

## 6. Fases (cada una es un PR o más, integrable por separado)

| Fase | Entrega | Terminado cuando |
|---|---|---|
| **P1 Catálogo** | Migración (categorías, productos, códigos, impuestos, bodegas), rutas, permisos y pantalla de Productos con importación CSV | Se crean, editan y buscan productos por código; pruebas de rutas y permisos |
| **P2 Venta de mostrador** | `totals.ts` con pruebas, venta transaccional, pantalla Vender, ticket térmico, integración con turno y cierre | Turno de prueba con ventas mixtas (parqueo + tienda); cierre cuadra al peso |
| **P3 Inventario** | Libro de movimientos, kardex, ajustes, conteo físico, alertas de mínimo | Existencias = suma del libro (prueba); ajustes auditados |
| **P4 Compras** | Proveedores, compras, recepción y costo promedio | Prueba de costo promedio; margen correcto en reportes |
| **P5 DIAN y clientes** | Clientes, documento POS electrónico o factura, devoluciones y notas crédito | Transmisión validada en simulador y en el ambiente de pruebas del proveedor |
| **P6 Multi-sede y reportes** | Sync del catálogo, existencias por sede, traslados, reportes y asientos PUC | Central ve ventas y existencias de cada sede |
| **P7 Extras** | Cobro combinado ticket + productos en una sola venta, lotes y vencimientos, promociones y combos | Según prioridad tras uso real |

## 7. Decisiones de Claude (revisables)

- Libro de movimientos como fuente de verdad del stock y costo promedio ponderado (lo estándar en Colombia).
- Vender sin existencias: **permitido con alerta** por defecto (no frena la fila), configurable para bloquear.
- Precios **con IVA incluido** en pantalla (como se ve en tienda); la base se calcula hacia atrás.
- Catálogo maestro en el Central.
- Primero P1 a P3 (vender y controlar stock); la DIAN de productos en P5. Mientras tanto la venta sale con tiquete interno, marcado como **no válido como factura**. Por eso, la venta de productos en operación real espera a P5, salvo que el negocio ya facture por otro medio (obligación DIAN de documento equivalente electrónico).

## 8. Lo que queda al constructor

Nombres exactos de columnas e índices, diseño fino de cada pantalla, formato del CSV de importación y teclas rápidas.
