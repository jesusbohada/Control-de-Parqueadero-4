# AGENTS.md — Entrada para cualquier agente de IA

Este archivo es el punto de entrada para **cualquier herramienta de IA de código** (Claude, Antigravity/Gemini, Cursor, Copilot u otra). Es neutral: lo que aquí se dice aplica a todas.
Idioma del proyecto: **español** (respuestas, documentación y textos de la interfaz).

## Memoria compartida (leer siempre)

Todas las herramientas comparten la misma memoria, que vive en el repositorio:

- **[`docs/BITACORA.md`](docs/BITACORA.md)** — lo hecho y el estado actual: historial de cambios (fecha + PR + commit), estado de despliegue, verificación, riesgos/deuda abiertos y decisiones con su porqué. **Se LEE al empezar a trabajar y se ACTUALIZA al cerrar cada cambio, en el mismo commit/PR.**
- **[`docs/ROADMAP.md`](docs/ROADMAP.md)** — lo que falta, en fases P0/P1/P2 ("Tarea / Depende de / Terminado cuando"). **Se LEE al planear; cuando un punto se termina, se BORRA de ahí y se anota en el historial de la bitácora, en el mismo commit.**

Nunca escribir claves, tokens, contraseñas ni contenido de `.env` en estos documentos.

## Qué es

WolfZone POS: POS de parqueadero multi-sede (entradas/salidas, cobro y tarifas, turnos y cierres de caja, abonados, contabilidad PUC, facturación DIAN, impresión térmica, ANPR/pronósticos con IA y agente remoto FarmaDesk) y, desde diciembre 2026, **POS de tienda** (catálogo, ventas, inventario y compras; Fase 4 del roadmap). Topología: un **Servidor Central** y varias **sedes**; las sedes con `CENTRAL_SERVER_URL` + `SYNC_SHARED_KEY` traen los usuarios del Central. Más contexto: [`README.md`](README.md).

## Stack y arquitectura

- **Backend:** `server.ts` (Express + `pg`, ~0.5k líneas: arranque y middleware) + módulos en `server/`: `auth.ts` (seguridad), `centralSync.ts` (sync servidor↔servidor), `ws.ts` (hub WebSocket) y `routes/*.ts` (`registerXRoutes(app, deps)`: ai, audit, bootstrap, configs, databaseMaintenance, dian, farmadesk, postgresAdmin, printing, shifts, spots, subscribers, sync, system, tickets, users; POS de tienda: products, sales, inventory, purchases). `server/posLedger.ts` es el único punto que mueve existencias. Rutas nuevas: en el módulo de `server/routes/` correspondiente, no en `server.ts`.
- **Puertos:** 3000 (LAN), 3001 (WAN sucursales), 9050 (FarmaDesk).
- **Frontend:** React 19 + Vite 6 + Tailwind 4, en `src/`. Entrada `src/App.tsx` (~5.9k líneas).
- **BD:** PostgreSQL 16 (`database_schema.sql`). `src/db.ts` usa `DATABASE_URL` (.env) y nunca cambia a otra base (solo prueba otros puertos/claves locales para la misma base); fallback en memoria si PG no está listo. Al probar servidores, verificar en el log a qué base conectó.
- **Impresión térmica / cajón:** `scripts/*.ps1` vía `execFile('powershell.exe')`.
- **IA del producto:** Gemini (`@google/genai`) para pronósticos y ANPR.

## Comandos

| Comando | Qué hace |
|---|---|
| `npm run dev` | Arranca servidor + frontend (tsx `server.ts`, Vite en modo middleware) |
| `npm run verify` | Typecheck + pruebas. **Debe pasar antes de cada commit** |
| `npm run typecheck` | `tsc --noEmit` (0 errores; no introducir nuevos) |
| `npm test` | Pruebas `node:test` + tsx en `tests/*.test.ts` (tarifas, contabilidad/PUC, seguridad) |
| `npm run build` | Build de producción (Vite) |
| `npx tsx scripts/check-style-only.ts <archivo.tsx>` | Comprueba que un cambio en un componente toca **solo** `className` |
| `npx tsx scripts/reset_user_password.ts` | Restablece la clave de un usuario |

## Mapa rápido (leer solo lo necesario)

- Rutas API: `grep -rn "app\.\(get\|post\|put\|delete\|patch\)(" server.ts server/routes`
- Tipos/permisos RBAC: `src/types.ts` (`UserPermissions`).
- Sync central ↔ sucursales: `server/routes/sync.ts` (`/api/sync/*`), `src/services/centralSyncService.ts`.
- Tickets/turnos: `server/routes/tickets.ts`, `server/routes/shifts.ts`, `src/components/OperationsView.tsx`, `src/components/CashShiftModal.tsx`.
- POS de tienda: lógica pura en `src/services/pos/` (`catalog`, `totals`, `stock`, `costing`, con pruebas en `tests/pos*.test.ts`), rutas en `server/routes/{products,sales,inventory,purchases}.ts` (la anulación es `POST /api/pos/sales/:id/void`; el turno vive en el cliente y `src/App.tsx` aplica la venta, la anulación y el pago de compras con `handlePosSale*` / `handlePosPurchasePaidFromShift`), pantallas en `src/components/pos/`, tablas `pos_*` en `src/db.ts` (`INIT_SCHEMA_SQL`, idempotente) y espejo en `database_schema.sql`. Diseño: `docs/superpowers/specs/2026-12-07-pos-inventario-design.md`.
- Probar el servidor con datos: crear una base temporal (p. ej. `wolfzone_pos_selftest`), apuntar `DATABASE_URL` a ella, correr `initDatabase()`, confirmar el nombre de la base y borrarla al final (`DROP DATABASE ... WITH (FORCE)`). Nunca contra la base real.

## Reglas de trabajo

- Archivos gigantes: buscar con grep y leer por rangos; nunca leer `server.ts` o `src/App.tsx` completos.
- **No tocar** `data/`, `backups/`, `global-config.json`, `.env` (datos reales de operación).
- Cambios pequeños e incrementales; un commit por cambio lógico, mensajes estilo `feat(scope): ...` / `fix(scope): ...` / `style(ui): ...` / `docs: ...`.
- Trabajar en rama + PR; la CI (`.github/workflows/ci.yml`) debe estar en verde. No integrar sin aprobación del responsable.
- **Rediseño visual** (guía: [`docs/GUIA_ESTILO.md`](docs/GUIA_ESTILO.md)): cambiar el aspecto sin quitar nada de lo que se muestra ni de lo que se puede hacer. Se rediseña la pantalla existente cambiando solo `className` y se comprueba con `scripts/check-style-only.ts`. Nunca tocar áreas imprimibles (`#printable-ticket`, `.printable-receipt`: papel térmico 58/80 mm). Los cambios de lógica van en commits aparte.
- **Seguridad** (`server/auth.ts`): todo `/api` exige sesión (Bearer) salvo `PUBLIC_ROUTES`; `/api/sync/*` acepta `X-Sync-Key` (`SYNC_SHARED_KEY`). Rutas sensibles usan `requirePermission(...)` / `requireMaster`. Claves de usuario en hash scrypt; nunca devolver ni guardar texto plano en el cliente.
- Frontend: `src/utils/authSession.ts` intercepta `fetch` (token/sync key). Descargas por navegación directa → `withAccessToken(url)`.
- WebSocket `/ws`: credencial en la URL (`auth`, `syncKey` o `agentKey` del agente FarmaDesk); eventos de control (mouse/teclado) solo desde conexiones de confianza. Login/PIN con límite de intentos (`AttemptLimiter`); claves de fábrica obligan a cambiarla (`mustChangePassword`).
- Sync servidor↔servidor (`server/centralSync.ts`): la clave de sync solo sirve para rutas de nodo; operaciones de administración de red (`POST global-config`, paquetes, versiones, despliegues, borrar sedes, `server-config`) exigen sesión de usuario con permiso. `global-config` nunca entrega ni guarda claves para navegadores.
- Nunca usar `exec` con strings interpolados; usar `execFile` con argumentos.
- Esmero extra (revisión cuidadosa, pruebas) en seguridad, dinero (caja, cierres, DIAN) y migraciones de BD.

## Integraciones

- **GitHub:** repositorio `jesusbohada/Control-de-Parqueadero-4`; PRs con `gh`.
- **CI:** GitHub Actions (`ci.yml`: typecheck y pruebas) y la revisión automática Graphify en cada PR.
- **Gemini API** (producto: pronósticos y ANPR), configurada por el usuario en la app; nunca en el repositorio.

## Atribución de commits

Cada herramienta añade al final del mensaje de commit su propia línea de coautoría (`Co-Authored-By: ...`) cuando su política lo indique; los detalles específicos de cada herramienta están en su archivo (`CLAUDE.md`, `GEMINI.md`, etc.). Los commits hechos a mano no llevan línea de IA.

## Archivos por herramienta

- [`CLAUDE.md`](CLAUDE.md) — Claude (Claude Code).
- [`GEMINI.md`](GEMINI.md) — Antigravity / Gemini.
- Otras herramientas (Cursor, Copilot, etc.): leer este archivo y la memoria compartida.
