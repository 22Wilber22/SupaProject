# Bitácora nocturna — `22Wilber22/SupaProject`

Sesión autónoma iniciada el **2026-12-11** (zona horaria local CST / UTC-6) partiendo desde `main` (`ba6c3d4`).  
Reglas cumplidas en todas las ramas: cero push o merge directo a `main`, cero cambios a esquema/RLS/Auth/datos de Supabase, cero `service_role`, contraseñas ni `.env.local` en Git.

---

## Resumen por tarea

| # | Hora (CST) | Tarea | Rama | PR | Estado | Pruebas / Build reales |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | 00:22 | Unificar textos a voseo (`Subí en / Bajá en`) | `feat/voseo-unificado` | [#3](https://github.com/22Wilber22/SupaProject/pull/3) | Listo | 21/21 tests, `tsc`, `build` (`647.83 kB`) |
| 2 | 00:23 | Persistencia de favoritas (`cf_favoritas`) al recargar | `feat/favoritas-persistencia` | [#4](https://github.com/22Wilber22/SupaProject/pull/4) | Listo | 23/23 tests (`jsdom` recarga), `tsc`, `build` (`648.15 kB`) |
| 3 | 00:24 | Lazy-load de Leaflet y panel del motorista | `feat/lazy-bundle` | [#5](https://github.com/22Wilber22/SupaProject/pull/5) | Listo | 21/21 tests, `tsc`, `build` (`index` bajó a **`485.95 kB`**) |
| 4 | 00:25 | Caducidad de señal en Inicio (`> 35 s` → `Sin estimación`) | `feat/caducidad-inicio` | [#6](https://github.com/22Wilber22/SupaProject/pull/6) | Listo | 24/24 tests (`HomeSummaryView.test.tsx`), `tsc`, `build` |
| 5 | 00:26 | Accesibilidad AA, `aria-label`, foco visible y `>= 44 px` | `feat/accesibilidad` | [#7](https://github.com/22Wilber22/SupaProject/pull/7) | Listo | 36/36 tests (`a11y.test.ts`), `tsc`, `build` |
| 6 | 00:28 | PWA básica (manifest, íconos, Agregar a inicio, sin SW) | `feat/pwa-basica` | [#8](https://github.com/22Wilber22/SupaProject/pull/8) | Listo | 23/23 tests (`pwa.test.ts`), `tsc`, `build` (`dist/manifest.webmanifest`) |
| 7 | 00:29 (fix 00:31) | Motorista: «Elegí tu ruta» solo lectura con unidad asignada | `feat/motorista-elegir-ruta` | [#9](https://github.com/22Wilber22/SupaProject/pull/9) | Corregido en revisión | 24/24 tests (`DriverView.route.test.ts`), `tsc`, `build` |
| 8 | 00:29 | Propuesta `docs/datos-reales.md` (San Salvador + fuentes) | `feat/docs-datos-reales` | [#10](https://github.com/22Wilber22/SupaProject/pull/10) | Listo | 21/21 tests, `tsc`, `build`, solo 1 archivo nuevo |
| 9 | 00:30 | `README.md` completo (setup, env, arquitectura, 2 dispositivos) | `feat/readme-completo` | [#11](https://github.com/22Wilber22/SupaProject/pull/11) | Listo | 21/21 tests, `tsc`, `build` |
| 10 | 00:32 | Bitácora nocturna (`NOCHE.md`) + auto-revisión de PRs | `feat/bitacora-noche` | Ver sección final | Listo | Auditoría de diffs de PR #3–#11 |

---

## Dudas y decisiones tomadas (opción más segura)

1. **Tarea 1 (`feat/voseo-unificado` — PR #3):**
   - *Duda:* Los tooltips del mapa decían `1 · Subís aquí` / `2 · Bajás aquí`, mientras `planTripToDestination` decía `Subite en / bajate en` y la tarjeta decía `Subí en / Bajá en`.
   - *Decisión:* Unificar a `Subí en / Bajá en` en `transit.ts` y `Subí aquí / Bajá aquí` en `TransitMap.tsx` para mantener voseo uniforme sin romper tests.

2. **Tarea 2 (`feat/favoritas-persistencia` — PR #4):**
   - *Duda:* Node 26 con Vitest `jsdom` expone `window.localStorage` como `undefined` si no se pasa `--localstorage-file`.
   - *Decisión:* Se agregó `jsdom` como `devDependency` y en `useFavoritas.reload.test.tsx` se aseguró una instancia estándar `Storage` en `window.localStorage` / `globalThis.localStorage` cuando falta, permitiendo probar `createRoot` → mutar `cf_favoritas` → `unmount()` → nuevo `createRoot` sin mockear `useFavoritas`. Además se endureció `isValidFavorita` y se añadió listener de evento `storage`.

3. **Tarea 3 (`feat/lazy-bundle` — PR #5):**
   - *Duda:* Si usar `manualChunks` en `vite.config.ts` además de `import()` dinámico.
   - *Decisión:* Solo `React.lazy(() => import(...))` para `TransitMap` (moviendo también `leaflet/dist/leaflet.css` fuera de `main.tsx`) y `DriverView`, porque con eso el chunk principal bajó de `647.84 kB` a **`485.95 kB`** (por debajo del límite de 500 kB de Vite sin configuración extra).
   - *Nota al integrar PR #5 + PR #6:* `HomeSummaryView.test.tsx` (PR #6) mockea `./TransitMap`; cuando ambos se mergeen, convendrá verificar `HomeSummaryView.test.tsx` con `LazyTransitMap` (o esperar la microtarea de `React.lazy`).

4. **Tarea 4 (`feat/caducidad-inicio` — PR #6):**
   - *Decisión:* En `HomeSummaryView.test.tsx` se mockeó únicamente `./TransitMap` para aislar Leaflet en `jsdom`, ejecutando `estimateArrival` y `getSignalStatus` reales con `nowMs` fijo (`35 s` vivo vs `36 s` → `Sin estimación` + `is_active: false` → `Sin estimación`).

5. **Tarea 5 (`feat/accesibilidad` — PR #7):**
   - *Duda:* Textos secundarios `#6b7f7b` / `#667370` y `.btn--dark-primary` (`#406269`) estaban al límite/por debajo de 4.5:1.
   - *Decisión:* Oscurecer a `#435754` (claro) y `#2f5a61` (botón oscuro) manteniendo la estética, agregar `:focus-visible` específico en tema oscuro (`#a4e7c6`) y `min-height: 44px` en todos los botones/ítems interactivos, validado matemáticamente en `src/lib/a11y.test.ts`.

6. **Tarea 6 (`feat/pwa-basica` — PR #8):**
   - *Decisión:* Cumplir estrictamente «Sin service worker que cachee datos de Supabase» **no registrando ningún Service Worker**; solo `manifest.webmanifest`, íconos PNG/SVG en `public/icons/` y el hook `useInstallPrompt` en `ProfileView`.

7. **Tarea 7 (`feat/motorista-elegir-ruta` — PR #9):**
   - *Decisión:* Exponer `vehicles` desde `useTransitData` para resolver con precisión la ruta de `driver.vehicle_id` aunque existan varias unidades/rutas, y recordar explícitamente que la selección es de solo lectura.

8. **Tarea 8 (`feat/docs-datos-reales` — PR #10):**
   - *Decisión:* Usar placeholders explícitos (`13.0000, -89.0000`, `<...>`) en la plantilla SQL de `docs/datos-reales.md` para no introducir coordenadas inventadas.

9. **Tarea 9 (`feat/readme-completo` — PR #11):**
   - *Decisión:* Documentar el estado actual de `main` sin asumir features pendientes de los PRs abiertos.

---

## Ronda de auto-revisión (00:31 CST)

- Se auditaron los diffs y archivos modificados de los PRs **#3 a #11**:
  - Ningún PR toca `supabase/schema.sql`, RLS, Auth ni `.env.local`, ni expone `service_role` o contraseñas.
  - **Bug detectado y corregido en PR #9 (`feat/motorista-elegir-ruta`, commit `d656bf5`):** en `DriverView.tsx`, el `useEffect` que sincronizaba `selectedRouteId` tenía `routeConfirmed` en su lista de dependencias. Si un motorista confirmaba la ruta y luego cambiaba manualmente el `<select>` a otra ruta (lo cual pone `routeConfirmed = false`), el `useEffect` volvía a dispararse y reseteaba el `<select>` a la ruta inicial. Se corrigió usando `manualRouteRef` para respetar cualquier selección manual hasta que cierre sesión. Re-verificado con 24/24 tests, `tsc --noEmit` y `vite build` en verde.
