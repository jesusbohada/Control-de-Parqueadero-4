# Guía de estilo visual "Taquilla Clara"

Guía para rediseñar pantallas de WolfZone POS. Vale para cualquier persona o herramienta de IA (ver [`AGENTS.md`](../AGENTS.md)).

## Regla absoluta

- Solo se modifican los **valores** de los atributos `className` (strings o template literals).
- Prohibido cambiar textos visibles, JSX (añadir, quitar o mover elementos), props, handlers, condiciones fuera de `className`, estados, lógica o imports.
- Dentro de un template literal de `className` se pueden cambiar las clases de cada rama, pero **no** las condiciones.
- Si algo no se puede lograr solo con `className`, se deja como está y se anota.
- Tras editar, deben pasar:
  - `npx tsx scripts/check-style-only.ts <archivo.tsx>` (es sensible a los espacios al final de línea: no los cambies).
  - `npm run typecheck`.
- **Nunca** se restilizan las áreas imprimibles (`#printable-ticket`, `.printable-receipt`, "Printable Area"). Su formato es para papel térmico de 58/80 mm.
- Siempre se mantienen las variantes `dark:` (modo oscuro) y el contraste AA. Los botones de acción miden al menos 44 px de alto.

## Lenguaje visual

Referencias en el código: `src/components/OperationsView.tsx`, `src/components/patio/MapaPlazas.tsx` y `src/components/CashShiftModal.tsx`.

- **Tipografía:**
  - `font-mono` se quita salvo en números de ticket, placas, IP/URL/hashes y consolas. Los montos llevan `tabular-nums`.
  - Títulos de tarjeta: `font-display text-lg font-bold`, sin `uppercase` ni `tracking-*`.
  - Etiquetas: `text-[13px] font-medium text-slate-600 dark:text-slate-400`.
  - Equivalencias de tamaño y peso:

    | Antes | Después |
    |---|---|
    | `text-[9px]`, `text-[10px]` | `text-xs` |
    | `text-[11px]` | `text-[13px]` o `text-sm` |
    | `font-black` | `font-bold` |
- **Tarjeta grande** (contenedor de sección): `wz-surface rounded-[22px] border border-slate-900/[0.06] bg-gradient-to-b from-white to-slate-50/60 shadow-[0_1px_2px_rgba(15,23,42,.05),0_24px_48px_-28px_rgba(15,23,42,.35)] dark:border-white/[0.07] dark:from-slate-900 dark:to-slate-900/80 dark:shadow-[0_24px_48px_-28px_rgba(0,0,0,.8)]`
- **Tarjeta de indicador o métrica:** `wz-surface rounded-2xl border border-slate-900/[0.06] bg-white px-4 py-3.5 shadow-[0_1px_2px_rgba(15,23,42,.05),0_10px_24px_-16px_rgba(15,23,42,.3)] dark:border-white/[0.07] dark:bg-slate-900`. Los colores de estado se conservan en versión suave, por ejemplo `bg-emerald-50 border-emerald-200 dark:bg-emerald-500/10 dark:border-emerald-500/30`.
- **Encabezado de tarjeta:**
  - Sin fondo gris: `px-5 pt-5 pb-4 border-b border-slate-200/70 dark:border-slate-800`.
  - Icono: `h-10 w-10 rounded-xl bg-gradient-to-br from-slate-800 to-slate-950 text-white dark:from-slate-700 dark:to-slate-800`.
- **Inputs:** `min-h-[48px] rounded-xl border border-slate-300 bg-white px-3.5 text-base text-slate-900 focus:outline-none focus:ring-4 focus:ring-blue-500/25 focus:border-blue-600 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100`.
- **Chips u opciones seleccionables:**
  - Base: `min-h-[52px] rounded-2xl px-3 text-sm font-semibold transition focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-blue-500/30`.
  - Activo: `border-2 border-blue-700 bg-gradient-to-b from-blue-50 to-blue-100 text-blue-900 shadow-[0_8px_16px_-10px_rgba(29,78,216,.7)] dark:border-blue-400 dark:from-blue-500/20 dark:to-blue-500/10 dark:text-blue-100`.
  - Inactivo: `wz-tile border border-slate-200 bg-white text-slate-700 hover:-translate-y-px dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200`.
  - Se quitan los estilos de "teclado POS de hardware" (`pk-pos-key`, `border-b-4`, sombras duras).
- **Botón primario:** `min-h-[56px] rounded-2xl bg-gradient-to-b from-blue-600 to-blue-700 text-base font-bold text-white shadow-[0_14px_28px_-14px_rgba(29,78,216,.9)] hover:-translate-y-0.5 disabled:opacity-50 dark:from-blue-500 dark:to-blue-600`. Puede ser emerald si ya era verde (cobrar), y rose si es destructivo.
- **Botón secundario:** `min-h-[44px] rounded-xl border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-800 hover:bg-slate-50 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800`.
- **Avisos:** `rounded-xl border px-3.5 py-3 text-sm` con emerald, amber o rose suaves, por ejemplo `bg-amber-50 border-amber-200 text-amber-900 dark:bg-amber-500/10 dark:border-amber-500/30 dark:text-amber-200`.
- **Montos grandes** (total, vueltas): `font-display text-4xl font-bold tabular-nums`.
- **Placas:** se conserva la placa amarilla (`pk-plate-*`, `pk-mini-plate`, `font-plate`).
- **Radios:** `rounded-xl` o `rounded-2xl`. Nada de `rounded-md` en contenedores.
- **Efectos:** se quitan los brillos neón (`shadow-[0_0_8px_...]`). Las animaciones solo se dejan en indicadores en vivo, como `motion-safe:animate-pulse`.
- **Tablas:**
  - Cabecera: `text-[13px] font-medium text-slate-600 dark:text-slate-400 bg-slate-50 dark:bg-slate-800/60`.
  - Filas: `border-t border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/50`.
  - Celdas: `px-4 py-3`.
- **Modales:**
  - Contenedor: `wz-surface rounded-[22px]` con fondo opaco (`bg-white dark:bg-slate-900`).
  - Overlay: `bg-slate-950/50 backdrop-blur-sm`.
- **Pestañas:**
  - Contenedor segmentado: `inline-flex rounded-xl border border-slate-200 bg-white p-1 dark:border-slate-700 dark:bg-slate-900`.
  - Activa: `bg-slate-900 text-white dark:bg-white dark:text-slate-900`.
  - Inactiva: `text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800`.
  - Alto mínimo de 44 px. Si son muchas, `overflow-x-auto`.
- **Color de estado:**
  - Se conserva la semántica: libre/ok en emerald, alerta en amber y error/ocupado en rose.
  - El dinero (esperado, contado, diferencia) lleva `tabular-nums`.
- **QR y logos:** siempre sobre fondo blanco, para que se puedan escanear.
- **Billetes:** se conservan sus colores oficiales (`pk-bill-*`).
- **Cristal:** las superficies grandes llevan `wz-surface` y las pequeñas `wz-tile`. El efecto lo aplica el CSS de `src/index.css` cuando el usuario activa "Cristal".
