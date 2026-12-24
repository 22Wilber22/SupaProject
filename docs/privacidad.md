# Páginas legales, permiso de ubicación y eliminar cuenta

Los textos son un borrador hecho leyendo el código y la ley. **No los revisó un abogado.**

## Antes de publicar (lo hace el dueño, en este orden)

1. Completar `src/legal/responsable.ts`: nombre, correo, dirección y días que se guarda el
   recorrido. Es público. Mientras falte algo, el build de producción de Vercel falla a propósito
   y sigue en línea la versión anterior.
2. Aplicar `supabase/privacidad.sql` en el SQL Editor. No cambia lo que ya existe y la app actual
   sigue igual. **Va antes del merge:** sin esa tabla la app nueva no deja compartir con GPS.
3. En el mismo archivo, sección BORRADO AUTOMÁTICO: poner los días y correrla. El número tiene
   que ser el mismo del paso 1; dejarlo escrito ahí también (una prueba lo revisa).
4. Respaldo `respaldo/antes-de-pr<N>` y merge.
5. Probar con una cuenta de prueba desechable: aceptar el aviso, retirar el permiso y eliminar la
   cuenta.

## Cómo funciona

- **Páginas:** `/terminos`, `/privacidad` y `/eliminar-cuenta`. Cada una es un `index.html` propio,
  así que no necesitan `vercel.json`. Si algún día la app va a Google Play, `/eliminar-cuenta` es
  el enlace web que pide para borrar cuentas.
- **Otro país:** el texto es común y lo que cambia (ley, derechos, plazos, autoridad) está en
  `src/legal/paises/`. Copiar `sv.ts`, llenarlo con la ley de ese país y sumarlo en `index.ts`.
  Falta decidir cómo elige la app el país cuando haya más de uno.
- **Permiso:** al tocar «Compartir ubicación» por primera vez sale el aviso. Se guarda la versión y
  la fecha en `location_consents`. Si cambia qué se guarda, quién lo ve o por cuánto tiempo, subir
  `VERSION_AVISO_UBICACION` en `src/legal/version.ts` y se vuelve a pedir.
- **Eliminar cuenta:** pide la contraseña y llama a `eliminar_mi_cuenta()`. La función no recibe
  ningún dato: solo borra la cuenta de la sesión, y solo si la contraseña se puso hace menos de 5
  minutos. No hay llaves privadas en la app.
- **Recorridos:** se borran con la cuenta. Quitarles solo el nombre no alcanza: con el bus y la hora
  se sabe quién manejaba. Las paradas que ya se sacaron de ellos se quedan.

## Qué actualizar si se mergea otro PR

- **Panel de flota (#28, #35):** el dueño del bus vería posición, vueltas y nombre del motorista.
  Hay que decirlo en `Privacidad.tsx` y `LocationNotice.tsx`, y subir la versión del aviso. El
  borrado de cuenta ya quita el nombre de las vueltas si esas tablas existen.

## Probar el SQL en local

Con los pasos de `supabase/pruebas/README.md`, después de `trayecto-102.sql`:

```bash
$P -f supabase/privacidad.sql                    # dos veces: debe pasar igual
$P -f supabase/pruebas/privacidad-prueba.sql     # debe terminar en «TODO OK»
```
