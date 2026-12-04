<!-- BEGIN:nextjs-agent-rules -->
# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` before writing any code. Heed deprecation notices.
<!-- END:nextjs-agent-rules -->

# TallerTrack — Engineering, Multi-Tenant & UX Constitution (CGOS v2.0)

> **Venture:** **TallerTrack** (Holding: ConfiaTech HQ)  
> **Arquetipo de Diseño:** *Dirty Hands UX (Patio/Rampa) & POS Mostrador de Alta Velocidad*  
> **Cliente Cero / Laboratorio:** Taller Cova (`Tenants/Tenant - Taller Cova (Cliente Cero).md`)  
> **Misión:** Recepción en patio en < 90 segundos, expediente clínico automotriz y caja blindada con arqueo ciego.

---

## 1. Fuente Suprema de la Verdad en Obsidian & Regla Multi-Tenant

En este repositorio **está prohibido crear `BACKLOG.md`, `PENDIENTES.md`, `TECH_DEBT.md` o `IDEAS.md`**. Toda especificación, backlog multi-área y arquitectura reside en **`G:\Mi unidad\Obsidian\TallerTrack\`**:
- **Índice Maestro:** `00 - TallerTrack MOC.md` | **Backlog Activo:** `02 - BACKLOG.md` | **Radar/Deuda:** `03 - RADAR_Y_DEUDA.md`
- **Capas de Personalización:** `05 - PERSONALIZACION_MULTITENANT.md` | **Clientes:** `Tenants/`
- **Diseño & Ingeniería:** `20 - Producto y Diseno UX MOC.md` | `30 - Ingenieria, Datos e Infraestructura MOC.md`

### Regla Obligatoria de las "3 Cubetas" (Core vs. Tenant)
Antes de implementar cualquier requerimiento originado en un taller cliente (ej. Taller Cova):
1. **Cubeta 1 (Core Universal):** Si sirve al 80%+ de talleres/llanteras → programar en flujo estándar.
2. **Cubeta 2 (Parametrizable):** Si el monto, porcentaje o módulo varía entre negocios (ej. % descuento efectivo, fondos duales F1/F2, activar/apagar Portal Público DVI) → parametrizar en base de datos (`tenant_settings` / `caja_fondos`) con default neutro y registrarlo en `05 - PERSONALIZACION_MULTITENANT.md`.
3. **Cubeta 3 (Excepción de Tenant):** Si es único de un cliente → aislar mediante catálogos o adaptador limpio; **jamás escribir `if (slug === 'cova')` en componentes compartidos**.

---

## 2. Stack Real Verificado & Comandos Exactos

- **Stack:** Next.js `16.2.9` (App Router), React `19.2.4`, TypeScript `5`, Tailwind CSS `v4`, `@supabase/ssr` + `@supabase/supabase-js`, `@ducanh2912/next-pwa`, `dexie` (IndexedDB), `sonner`, `exceljs`, `vitest` `4.1.9`.
- **Comandos Oficiales (`package.json`):**
  - Desarrollo: `npm run dev`
  - Compilación estricta (obligatoria antes de commit): `npm run build` (`next build --webpack`)
  - Pruebas automatizadas (>137 tests): `npm run test` (`vitest run`)
  - Linter: `npm run lint`

---

## 3. Arquetipo Visual & Ergonómico ("Dirty Hands UX")

1. **Target Táctil Mínimo de 48px (`h-12` / `h-14`):** Todo botón principal (`Cobrar`, `Crear Orden`, `Aceptar`), input numérico o selector en piso debe operarse sin esfuerzo con dedos manchados o guantes.
2. **Alto Contraste Innegociable:** Textos principales en `text-slate-900`/`text-zinc-900` sobre superficies `bg-white` o `bg-slate-50`; semáforo evidente (esmeralda pagado/aprobado, ámbar presupuesto/diferido, rojo orden detenida).
3. **Flujos Flash (< 90 Segundos):**
   - **Recepción Express vs. DVI:** En modo Express no bloquear por kilometraje ni gasolina (`No Aplica`); botón directo para cliente *Público en General*.
   - **POS Mostrador & Split Multi-Pago:** Alta rápida de cliente/vehículo sin salir del modal, soporte nativo de pagos divididos (efectivo, SPEI multi-cuenta, TPV + MSI), sincronización Realtime multi-computadora y recibos/Corte Z en Tamaño Carta.

---

## 4. Invariantes de Seguridad, Datos y Tesorería

- **Multi-Tenant RLS Estricto:** 100% de tablas (incluyendo `caja_fondos`, `caja_turnos`, `caja_arqueos_denominaciones`, `caja_traspasos_fondos` y `cuentas_bancarias`) requieren `ENABLE ROW LEVEL SECURITY` aislado por `empresa_id`.
- **Atomicidad Financiera:** Deducciones de stock, traspasos entre fondos (F1 ↔ F2), cobros split y cierres de turno se ejecutan mediante RPCs PostgreSQL atómicas (`FOR UPDATE`) y registran rastro en `audit_logs`.
- **Arqueo Ciego (Corte Z):** Prohibido mostrar el saldo esperado en efectivo antes de capturar el conteo físico por denominaciones.
- **Tipado Riguroso:** Cero `any` en entidades de Supabase; regenerar tipos TypeScript al alterar cualquier tabla o RPC en el mismo commit.

---

## 5. Exclusiones Estrictas (Prohibiciones)

- 🚫 **PROHIBIDO** usar el nombre obsoleto `AutoListo` en código nuevo, UI, textos o commits.
- 🚫 **PROHIBIDO** anidar modales (modal sobre modal); usar steps inline, acordeones o drawers laterales.
- 🚫 **PROHIBIDO** tablas anchas con scroll horizontal roto en viewports `< 1024px` (renderizar tarjetas apiladas).
- 🚫 **PROHIBIDO** bloquear cobros u órdenes por campos opcionales vacíos (usar RFC genérico `XAXX010101000` si falta dato fiscal).

---

## 6. Disciplina Git & Despacho (`ship-sprint-task`)

- **1 Feature = 1 Rama:** `feature/nombre` o `fix/nombre`. Prohibidas las micro-ramas.
- **Commits Semánticos:** `tipo(tallertrack/modulo): descripción clara #TASK_ID`.
- **Cierre Sincronizado:** Verificar `npm run build` (0 errores) → push → marcar `[x]` en `G:\Mi unidad\Obsidian\TallerTrack\02 - BACKLOG.md` → completar tarea en Asana (`<!-- asana:GID -->`).
