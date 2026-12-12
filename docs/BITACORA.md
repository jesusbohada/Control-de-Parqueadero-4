# Bitácora del proyecto — WolfZone POS (Control de Parqueadero)

Documento vivo: qué es el sistema, qué se ha hecho, en qué estado está cada equipo, qué falta y qué riesgos siguen abiertos.
**Regla:** se LEE al empezar a trabajar y se ACTUALIZA al cerrar cada cambio (PR integrado, despliegue, decisión), en el mismo commit/PR. Vale para cualquier persona o herramienta de IA que trabaje en el proyecto (ver [`AGENTS.md`](../AGENTS.md)).
Nunca escribir aquí claves, tokens ni contenido de `.env`.

_Última actualización: 2026-12-12_

---

## 1. Qué es

POS de parqueadero multi-sede: entradas/salidas, cobro y tarifas, turnos y cierres de caja, abonados, contabilidad PUC, facturación DIAN, impresión térmica, ANPR/pronósticos con IA (Gemini) y agente remoto FarmaDesk.

- **Topología:** un **Servidor Central** y varias **sedes** (sucursales). Las sedes con `CENTRAL_SERVER_URL` + `SYNC_SHARED_KEY` traen los usuarios del Central.
- **Stack:** Express + PostgreSQL 16 (`server.ts` + `server/`), React 19 + Vite 6 + Tailwind 4 (`src/`). Puertos 3000 (LAN), 3001 (WAN sucursales), 9050 (FarmaDesk).
- Detalle técnico y reglas de trabajo: [`AGENTS.md`](../AGENTS.md) (entrada común para todas las herramientas de IA).

## 2. Documentos relacionados

| Documento | Para qué |
|---|---|
| [`AGENTS.md`](../AGENTS.md) | Entrada común para cualquier herramienta de IA: stack, comandos, reglas e integraciones |
| [`CLAUDE.md`](../CLAUDE.md) / [`GEMINI.md`](../GEMINI.md) | Lo específico de Claude / puntero para Antigravity-Gemini |
| [`README.md`](../README.md) | Visión general, instalación rápida (Linux/Windows) y scripts |
| [`docs/ROADMAP.md`](ROADMAP.md) | Lo que viene: fases, prioridades y criterio de terminado |
| [`docs/DESPLIEGUE_SEGURIDAD_2026-11.md`](DESPLIEGUE_SEGURIDAD_2026-11.md) | Pasos para llevar la actualización de seguridad y el POS de tienda al Central y a las sedes |
| [`docs/GUIA_ESTILO.md`](GUIA_ESTILO.md) | Guía de estilo visual "Taquilla Clara" (regla de solo `className`) |
| [`docs/superpowers/specs/2026-12-07-pos-inventario-design.md`](superpowers/specs/2026-12-07-pos-inventario-design.md) | Diseño del POS de productos e inventario (Fase 4) |
| [`MANUAL_INSTALACION_SERVIDOR_Y_SUCURSALES.md`](../MANUAL_INSTALACION_SERVIDOR_Y_SUCURSALES.md) | Instalación (oct-2026; no incluye cambios de nov/dic) |
| [`MANUAL_SERVIDOR_LINUX_KUBUNTU.md`](../MANUAL_SERVIDOR_LINUX_KUBUNTU.md) | Servidor en Linux (oct-2026; no incluye cambios de nov/dic) |
| [`UI_UX_AUDIT.md`](../UI_UX_AUDIT.md) | Auditoría de interfaz (oct-2026) |

## 3. Historial de cambios integrados en `main`

| PR | Fecha | Commit | Cambio |
|---|---|---|---|
| #1 | 2026-11-26 | `4277448` | **Seguridad fases 1 y 1b + estabilidad:** toda la API exige sesión, claves en hash scrypt, permisos (RBAC) en el servidor, WebSocket autenticado, límite de intentos de login, cambio obligatorio de clave de fábrica, pruebas de tarifas/contabilidad/seguridad con CI, 0 errores de TypeScript, corrección de doble conteo de descuentos en PUC |
| #2 | 2026-11-26 | `77110ff` | Sincronización servidor↔servidor; la clave de sync solo sirve para rutas de nodo |
| #3 | 2026-11-26 | `77a9e76` | `server.ts` dividido en módulos `server/routes/*` |
| #4 | 2026-11-26 | `4af3b21` | Permisos exigidos en rutas de tickets y plazas |
| #5 | 2026-11-26 | `a3eda0c` | Hub WebSocket movido a `server/ws.ts` |
| #6 | 2026-11-26 | `22c6097` | Limpieza de imports sin uso |
| #7 | 2026-11-26 | `7cfc3c1` | Usuarios de fábrica creados al arrancar con base vacía |
| #8 | 2026-11-26 | `4e36ac7` | Guía de despliegue de la actualización de seguridad |
| #9 | 2026-11-26 | `5c40b08` | La app nunca cambia a otra base de datos si falla `DATABASE_URL` |
| #10 | 2026-11-26 | `63f691a` | **Patio POS nuevo** (claro/oscuro) con selector Clásica/Nueva por usuario; además, el usuario exacto gana sobre el alias de login cajero/caja |
| #11 | 2026-11-27 | `c8dd555` | **Mapa de plazas nuevo** (claro/oscuro) con el mismo selector |
| #12 | 2026-11-27 | `0139ab4` | **Efecto Cristal** opcional (por usuario, apagado por defecto) en las vistas nuevas |
| #13 | 2026-11-27 | `4fa90df` | Bitácora viva del proyecto (`docs/BITACORA.md`) |
| #14 | 2026-11-27 | `de054c8` | Roadmap del proyecto (`docs/ROADMAP.md`) |
| #15 | 2026-11-27 | `6d6fa2c` | **Rediseño completo del Patio sin perder funciones:** se retiró el Patio nuevo recortado (ocultaba medios de pago, descuentos, convenios, ticket perdido, DIAN, placa extranjera, ANPR y la tabla) y se rediseñó la pantalla completa cambiando solo estilos (verificado con `scripts/check-style-only.ts`). El Mapa nuevo quedó con todo lo del clásico. Cristal también en el Patio |
| #16 | 2026-11-27 | `6b75f59` | **Rediseño de Turno y caja** (arqueo, cierre del día, gastos/recogidas/ingresos, histórico integrado, modales de impresión, comprobante y PIN) solo en estilos (checker OK); el comprobante térmico impreso no se tocó. Corregido: el horario de cada arqueo cerrado mostraba la fecha fija "19/10/2026" en vez de la real |
| #17 | 2026-11-27 | `044ecc9` | Rediseño del **panel histórico de arqueos y cierres** (`CashShiftsHistoryModal`, también en Reportes) y sus modales (recálculo, notas, auditoría, marco de impresión), solo estilos; comprobante imprimible intacto |
| #18 | 2026-11-27 | `70039ab` | Rediseño de **Abonados** (`SubscribersModal`): métricas, filtros, tabla con estados activo/por vencer/vencido y formulario de alta/edición, solo estilos |
| #19 | 2026-11-27 | `311bc56` | Rediseño de **Reportes** (`RealTimeReports`, `ExecutiveSummaryReport`): resumen, contable PUC/DIAN, análisis, IA, histórico de tickets y cierres, solo estilos. Corregido: con cierres sin total se mostraban **$440.000 inventados** (dato de demostración), y una fecha fija "19/10/2026" en los arqueos |
| #20 | 2026-11-27 | `5c3bd52` | Rediseño de **Usuarios y permisos** (`UsersManagementModal`): lista de usuarios, perfiles, matriz de permisos por perfil, formulario de alta/edición, modales y casillas de permisos/visibilidad, solo estilos |
| #21 | 2026-11-27 | `2238ba1` | Rediseño de **Configuración**: Tarifas (`RatesSettingsModal`), Medios de pago (`PaymentMethodsSettings`, QR con fondo blanco), Categorías de vehículo, Convenios comerciales y Conceptos de gasto, solo estilos |
| #22 | 2026-11-27 | `0917a92` | Rediseño de **Gestión de plazas**, **Impresoras** (ticket de prueba imprimible intacto) y **Modo de trabajo**, solo estilos |
| #23 | 2026-12-01 | `5cd8d26` | **Barra lateral vidriosa**: con Cristal activado, la barra lateral es de vidrio (translúcida con desenfoque) y el fondo de la app lleva color suave; con fallback sólido sin `backdrop-filter` o con transparencia reducida |
| #24 | 2026-12-01 | `5a94d55` | Rediseño de **Sedes**, **Hub central** (con variantes de modo oscuro añadidas), **Sincronización**, **Panel central** (sigue oscuro por diseño), **Cámaras ANPR** y **Actualizador de software**, solo estilos |
| #25 | 2026-12-07 | `3880026` | **Memoria compartida para varias herramientas de IA:** `AGENTS.md` (entrada común), `GEMINI.md` (puntero para Antigravity/Gemini), `CLAUDE.md` reducido a lo específico de Claude; la bitácora gana la columna de commit |
| #26 | 2026-12-07 | `4edabbf` | Rediseño de **barra superior**, **pestañas de trabajo**, **ventana del ticket** (ticket imprimible intacto), **QR de pago**, **escáner de tickets** e **inicio de sesión**, solo estilos. Guía de estilo movida al repo (`docs/GUIA_ESTILO.md`); política de modelos completada en `CLAUDE.md` |
| #27 | 2026-12-07 | `69e14ff` | **Diseño del POS de productos e inventario** (`docs/superpowers/specs/2026-12-07-pos-inventario-design.md`): la app venderá productos además de tickets; fases P1–P7 agregadas al roadmap (Fase 4). Solo documentación |
| #28 | 2026-12-07 | `c90a810` | **POS 4.1 — Catálogo de productos:** tablas `pos_*` (impuestos IVA/INC sembrados, categorías, productos, códigos de barras con factor de presentación, bodegas), API `/api/pos/*` (`server/routes/products.ts`) con auditoría de altas y cambios de precio, permisos `canSellProducts`/`canManageProducts`, pantalla **Productos (Tienda)** con búsqueda, ficha, margen e importación CSV todo-o-nada. Reglas probadas en `src/services/pos/catalog.ts` |
| #29 | 2026-12-07 | `dfaf486` | **POS 4.2 — Venta de mostrador:** pantalla **Vender (Tienda)** (escáner, búsqueda, cantidades, descuentos solo con `canManageProducts`, pago mixto con vueltas, F12/Esc, tiquete térmico interno), API `/api/pos/sales` que recalcula precios e impuestos en el servidor y guarda venta + ítems + pagos en una sola transacción (409 si el total cambió), cálculo en centavos enteros (`src/services/pos/totals.ts`). Cada venta suma al turno abierto como ingresos "Venta tienda #N" por medio de pago (efectivo neto de vueltas), así el cierre cuadra |
| #30 | 2026-12-07 | `b9a4f6f` | **POS 4.3 — Inventario:** libro `pos_stock_movements` como única fuente de existencias y saldo `pos_stock_levels` con bloqueo de fila (`server/posLedger.ts`); cada venta descuenta existencias en su misma transacción (permite negativo con alerta "Reponer"); pantalla **Inventario (Tienda)** con existencias, alertas de mínimo/negativo, valor a costo, kardex por producto, ajustes con motivo (incluye inventario inicial, sin dejar negativo), conteo físico por diferencia y "Verificar libro". Permiso `canAdjustInventory` |
| #31 | 2026-12-07 | `554ae06` | **POS 4.4 — Compras y proveedores:** tablas `pos_suppliers`, `pos_purchases`, `pos_purchase_items`; recibir una compra (una transacción) suma existencias por el libro y recalcula el **costo promedio ponderado** (`src/services/pos/costing.ts`, costo sin IVA); NIT y factura de proveedor no se repiten; auditoría con el cambio de costo; permiso `canManagePurchases`; pantalla **Compras (Tienda)** |
| #32 | 2026-12-07 | `970a17d` | **Reportes — bloque de cierres sin datos ficticios (roadmap 1.4):** el bloque "Día 1 Operativo Simulado" ya leía el historial real, pero mostraba etiquetas y rellenos inventados ("Día 1 Operativo Completo", supervisor "Carlos Mario Zapata", consecutivo `Z-0001`, "simulación operativa"). Ahora muestra número y fecha reales de la jornada, "No registrado" si falta el supervisor y un aviso cuando no hay cierres |
| #33 | 2026-12-07 | `9ae7488` | **Docs — traspaso a Antigravity:** `AGENTS.md` con el POS de tienda y cómo probar contra base temporal; punto de continuación en la bitácora; roadmap 1.5 |
| #34 | 2026-12-09 | `02a5322` | **POS 4.8 — Anular ventas y pagar compras desde caja:** `POST /api/pos/sales/:id/void` (permiso nuevo `canVoidProductSales`: maestro y supervisor), solo ventas del turno abierto, motivo obligatorio; en una transacción con bloqueo de fila marca la venta `voided`, devuelve existencias (movimiento `devolucion`) y audita `POS_SALE_VOIDED`. En el turno los ingresos de la venta quedan en $0 con "ANULADA" y el motivo (cuadra efectivo y electrónicos). Panel **Ventas del turno** en Vender productos. Compras: casilla "Pagar en efectivo desde la caja del turno" → egreso del turno y columna `pos_purchases.paid_from_shift_id` |
| #35 | 2026-12-10 | `8b07dd7` | **Docs — documentación al día con el POS de tienda:** README (característica Tienda), guía de despliegue (qué cambia al desplegar el POS: tablas automáticas, permisos nuevos, comprobaciones), `AGENTS.md` (anulación y pago desde caja) |
| #36 | 2026-12-12 | `2e31d80` | **Docs — revisión y actualización:** bitácora, roadmap, README (usuarios de fábrica sin contraseñas en claro y sección de documentación), `AGENTS.md` y `CLAUDE.md` (`src/App.tsx` ~6.0k líneas) |
| #37 | 2026-12-12 | `ab861a5` | **Patio — valor actual con categorías de vehículo (roadmap 1.3):** la tabla de vehículos activos de `OperationsView.tsx` ahora pasa `vehicleCategories` a `calculateParkingFee`, igual que el mapa y el cobro; prueba agregada en `tests/billing.test.ts` |
| #38 | 2026-12-12 | `f9f8310` | **Reportes — horas pico reales (roadmap 1.5):** `computePeakHourRanges` (`src/utils/peakHours.ts`) calcula las horas pico a partir de `hourlyActivity.data` en `RealTimeReports.tsx` en lugar del texto fijo "08:00 - 10:00 y 16:00 - 18:30"; pruebas en `tests/peakHours.test.ts` |
| #39 | 2026-12-12 | `90f7203` | **FarmaDesk — limpieza (roadmap 3.3):** eliminado el duplicado `public/assets/farmadesk.exe` (7,2 MB), actualizado el fallback de `Iniciar-FarmaDesk.bat` a `public\farmadesk.exe` y reemplazada la ruta fija de desarrollo en `server/routes/farmadesk.ts` por `FARMADESK_EXE_PATH` |
| #40 | 2026-12-12 | `aefd3da` | **UI — `WebNotificationSettingsCard` (roadmap 2.2):** rediseño "Taquilla Clara" cambiando solo `className` (`check-style-only.ts` OK), claro/oscuro y superficies `wz-surface`/`wz-tile` |
| #41 | 2026-12-12 | `ba827e5` | **UI — `BarcodeScanToast` (roadmap 2.2):** rediseño "Taquilla Clara" cambiando solo `className` (`check-style-only.ts` OK), soporte claro/oscuro, sin animaciones neón y `tabular-nums`/`pk-mini-plate` |
| #42 | 2026-12-12 | `bd38440` | **UI — `AccessGate` (roadmap 2.2):** rediseño "Taquilla Clara" cambiando solo `className` (`check-style-only.ts` OK), superficies `wz-surface`/`wz-tile`, `font-display`, botones `min-h-[44px]`/`min-h-[56px]` y foco azul accesible |
| #43 | 2026-12-12 | `b9dc499` | **Seguridad/limpieza — `AccessGate`:** retirado el texto obsoleto `PIN Rápido: 1234` (el bypass de PIN ya no existía) y ajustada la etiqueta a "Ingreso Manual por Ruta Autorizada" |
| #44 | 2026-12-12 | `6749bbb` | **UI — `SystemRecoveryModal` (roadmap 2.2):** rediseño "Taquilla Clara" cambiando solo `className` (`check-style-only.ts` OK), soporte claro/oscuro, superficies `wz-surface`/`wz-tile`, `font-display` y botones `min-h-[44px]`/`min-h-[48px]` |
| #45 | 2026-12-12 | `d318420` | **UI — `FarmaDeskDocsModal` (roadmap 2.2):** rediseño "Taquilla Clara" cambiando solo `className` (`check-style-only.ts` OK), pestañas segmentadas `min-h-[44px]`, superficies `wz-surface`/`wz-tile`, `font-display` y claro/oscuro |
| #46 | 2026-12-12 | (al integrar) | **UI — `RemoteControlWorkspace` (roadmap 2.2):** rediseño "Taquilla Clara" cambiando solo `className` (`check-style-only.ts` OK), corrección de bordes/fondos oscuros en modo claro, superficies `wz-surface`, `font-display`, botones `min-h-[44px]`/`min-h-[48px]` |

Patio: una sola pantalla (completa, con el diseño nuevo), con Cristal opcional. Mapa: selector Clásica/Nueva (clásica por defecto).

## 4. Estado de despliegue

| Equipo | Estado |
|---|---|
| Equipo de desarrollo | Rol **sede**. Tiene `SYNC_SHARED_KEY` en `.env`; `CENTRAL_SERVER_URL` sin configurar a propósito (si se pone mientras el Central tenga código viejo, reemplazaría los usuarios locales) |
| Servidor Central | **Sin desplegar** (código anterior a noviembre) |
| Sedes | **Sin desplegar** |
| Agentes FarmaDesk | Hay que reinstalarlos tras el despliegue |

Orden obligatorio al desplegar: primero el Central, después cada sede (ver guía de despliegue).

## 5. Verificación

- `npm run verify` (typecheck + pruebas): 124/124 al 2026-12-09 (catálogo, ventas, anulación, inventario y compras POS). CI en GitHub en cada PR. Catálogo, ventas, inventario, anulación y compras POS (incluidas 10 ventas simultáneas y dos anulaciones simultáneas de la misma venta) se probaron además contra una base PostgreSQL temporal (creada y borrada en la prueba).
- Pruebas E2E manuales hechas en bases aisladas: entrada/salida/cierre de turno de cajero, supervisor, sync Central↔sede.
- El Patio rediseñado, el Mapa nuevo y Cristal solo se revisaron con datos de ejemplo (claro y oscuro); **falta probarlas en la app real** y medir el rendimiento del Cristal en las PCs de caja.

## 6. Riesgos y deuda abiertos

- Nunca levantar servidores de prueba contra la base real: verificar en el log la línea `[PostgreSQL] Conexión establecida ... a: <base>` antes de operar.
- PostgreSQL local usa autenticación `trust` solo para 127.0.0.1/::1 (la LAN se rechaza).
- 101 variables locales sin uso.
- `src/App.tsx` sigue en ~6.0k líneas (6.041); `OperationsView.tsx` ~4.2k (4.195).
- Manuales de instalación (`MANUAL_INSTALACION_SERVIDOR_Y_SUCURSALES.md` y `MANUAL_SERVIDOR_LINUX_KUBUNTU.md`) desactualizados respecto a noviembre (seguridad/sync) y diciembre (POS de tienda).
- Las pantallas del POS de tienda (Productos, Venta, Inventario, Compras) no se han revisado visualmente en el navegador ni en la app real.

- POS de tienda: las ventas salen con tiquete interno **no válido como factura** (DIAN en 4.5). No vender productos en operación real antes de 4.5, salvo que el negocio facture por otro medio. Solo se anulan ventas del turno abierto (las de turnos cerrados esperan las notas crédito de 4.5); el pago de compras desde caja es solo en efectivo y no se deshace desde la app.

## 7. Próximos pasos

Ver [`docs/ROADMAP.md`](ROADMAP.md) (fases, prioridades, dependencias y criterio de terminado).

**Punto de continuación (2026-12-12, `main` en `8b07dd7` + revisión de documentación):**
- POS de tienda: hechas 4.1 catálogo, 4.2 venta, 4.3 inventario, 4.4 compras y 4.8 anulación y pago de compras desde caja. Siguiente: **4.5** (DIAN y clientes; requisito para vender en real), después 4.6 y 4.7. Falta revisar en el navegador las pantallas del POS.
- Anulación (4.8): el turno vive en el cliente; `handlePosSaleVoided` en `src/App.tsx` deja en $0 los ingresos `conceptId: 'pos-sale'` de esa venta y `handlePosPurchasePaidFromShift` agrega el egreso `conceptId: 'pos-purchase'`. El servidor no sabe si un turno está abierto: solo exige que la venta sea del `shiftId` que envía el cliente.
- Cambios pequeños de Fase 1 (1.3 y 1.5) completados. Siguiente sin depender de despliegue: revisar en el navegador las pantallas del POS, o avanzar con **4.5** (DIAN y clientes) / **2.2** (pantallas restantes de estilo).
- Antes de vender productos en operación real hace falta 4.5 (DIAN).

## 8. Decisiones

- 2026-11-26 — Las vistas nuevas van detrás de un selector por usuario y equipo (localStorage), con la clásica por defecto, para cambiar sin riesgo y volver con un clic.
- 2026-11-26 — `CENTRAL_SERVER_URL` no se configura en el equipo de desarrollo hasta que el Central tenga el código nuevo.
- 2026-11-27 — El efecto Cristal aplica desenfoque solo a superficies grandes, para no penalizar PCs de caja modestas.
- 2026-11-27 — **Regla de rediseño:** cambiar el aspecto sin quitar nada de lo que se muestra ni de lo que se puede hacer. Se rediseña la pantalla existente cambiando solo estilos (`className`), comprobado con `npx tsx scripts/check-style-only.ts <archivo>`; no se crean pantallas paralelas recortadas.
- 2026-12-07 — El proyecto se trabaja con varias herramientas de IA (Claude, Antigravity/Gemini, Cursor, Copilot…). La memoria compartida vive en el repositorio (`docs/BITACORA.md`, `docs/ROADMAP.md`) y la entrada común es `AGENTS.md`; cada herramienta tiene solo un archivo corto con lo suyo.
- 2026-12-07 — **La app pasa a ser también POS de tienda** (productos e inventario) en la misma aplicación. Tablas relacionales propias con libro de movimientos como única fuente del stock (nunca se edita a mano), costo promedio ponderado, catálogo maestro en el Central, ventas en el mismo turno y cierre que el parqueo, dinero en centavos enteros y totales recalculados en el servidor. Diseño: `docs/superpowers/specs/2026-12-07-pos-inventario-design.md`.
- 2026-12-09 — **Anular una venta de tienda** deja sus ingresos del turno en $0 con la marca ANULADA y el motivo, en vez de un egreso: un egreso resta efectivo aunque la venta se haya pagado con tarjeta o Nequi. Solo se anulan ventas del turno abierto, para no alterar arqueos cerrados.
