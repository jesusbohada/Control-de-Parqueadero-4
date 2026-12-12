# Control de Parqueadero (WolfZone POS / FarmaDesk) — Claude

Sistema POS de parqueadero multi-sede. Responder siempre en español.

> Lo **compartido con todas las herramientas de IA** (contexto, stack, comandos, reglas, integraciones) vive en **[`AGENTS.md`](AGENTS.md)**: si algo difiere, manda `AGENTS.md`. Aquí se repite lo esencial por comodidad y se añade lo **específico de Claude**.

## Memoria compartida (leer siempre)

- [`docs/BITACORA.md`](docs/BITACORA.md): se LEE al empezar a trabajar y se ACTUALIZA al cerrar cada cambio (historial, despliegue, riesgos, decisiones), en el mismo commit/PR. Sin claves ni contenido de `.env`.
- [`docs/ROADMAP.md`](docs/ROADMAP.md): se LEE al planear; lo terminado se BORRA de ahí y se anota en el historial de la bitácora, en el mismo commit.

## Contexto esencial (resumen de AGENTS.md)

- **Backend:** `server.ts` (Express + `pg`, arranque y middleware) + `server/` (`auth.ts`, `centralSync.ts`, `ws.ts`, `routes/*.ts` con `registerXRoutes(app, deps)`). Rutas nuevas en su módulo de `server/routes/`, no en `server.ts`. Puertos 3000 (LAN), 3001 (WAN), 9050 (FarmaDesk).
- **Frontend:** React 19 + Vite 6 + Tailwind 4 en `src/`; entrada `src/App.tsx` (~6.0k líneas).
- **BD:** PostgreSQL 16; `src/db.ts` usa `DATABASE_URL` y nunca cambia a otra base. Al probar servidores, verificar en el log a qué base conectó.
- **Comandos:** `npm run dev`, `npm run verify` (debe pasar antes de cada commit), `npm run typecheck`, `npm test`, `npm run build`, `npx tsx scripts/check-style-only.ts <archivo.tsx>`, `npx tsx scripts/reset_user_password.ts`.
- **Reglas clave:** no tocar `data/`, `backups/`, `global-config.json`, `.env`; archivos gigantes por grep + rangos (nunca `server.ts` ni `App.tsx` completos); un commit por cambio lógico (`feat(scope): ...`); rediseño visual solo con `className` (checker OK), sin quitar funciones ni tocar áreas imprimibles; seguridad según `server/auth.ts` (sesión Bearer, `requirePermission`, claves scrypt); nunca `exec` con strings interpolados. Detalle completo en `AGENTS.md`.

## Específico de Claude

### Política de modelos
Usar siempre los modelos más recientes de cada familia (hoy: Opus 5.5, Sonnet 5.5, Haiku 5.5); no fijar versiones que queden obsoletas.
- **Líder** (el más capaz, Opus): arquitectura, servidor y base de datos, seguridad, integraciones, features multi-archivo y depuración difícil. Coordina, revisa y decide cuándo delegar.
- **Intermedio** (Sonnet): rutina de un archivo — estilos, un campo, un botón, pruebas, correcciones acotadas. En rediseños visuales, un subagente por archivo (en paralelo solo si son archivos distintos), cada uno con [`docs/GUIA_ESTILO.md`](docs/GUIA_ESTILO.md) y el checker de estilos; el líder verifica y hace los commits.
- **Ligero** (Haiku): trivial — renombrar, textos y etiquetas, búsquedas rápidas.
- Reglas: una tarea = una sesión enfocada; subagente `Explore` para búsquedas amplias; las tareas con su propio commit/PR van en sesión aparte; ediciones quirúrgicas (no reescribir archivos enteros). El usuario cambia el modelo principal con `/model`; el asistente solo lanza subagentes o sesiones y **propone** delegar cuando conviene.
- Esfuerzo bajo/medio por defecto; alto solo en seguridad, dinero (caja, cierres, DIAN) y migraciones de BD.

### Atribución de commits y PRs
- Commits hechos por Claude terminan con: `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`
- Descripciones de PR terminan con: `🤖 Generated with [Claude Code](https://claude.com/claude-code)`
- Integrar (merge) un PR solo con aprobación explícita del usuario para ese PR.
