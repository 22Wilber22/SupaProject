# ¿Cuánto Falta? · San Salvador

![Símbolo del busito](../public/icons/icon-192.png)

El símbolo es un busito visto de frente, en blanco sobre petróleo, con los faros en amarillo. Sale del ícono del bus del mockup de Figma (`src/assets/bus-dark.svg`). Funciona solo en la pestaña y va acompañado del nombre en el encabezado.

Paleta S1 Petróleo. Los valores viven en `src/lib/theme.ts` y en `:root` de `src/styles.css` (una prueba verifica que coincidan).

| Uso | Token | Color |
| --- | --- | --- |
| Botones primarios, tarjeta de inicio, línea de ruta, pin del bus | `--color-primary` | #0E5E63 |
| «Soy pasajero», «Compartir ubicación», punto destino | `--color-accent` | #F2C14E con texto #102F33 |
| Modo motorista | `--color-night` | #102F33 |
| Fondo claro | `--color-bg` | #F7F6F1 |
| Texto principal / secundario | `--color-text` / `--color-muted` | #10262A / #4A5B5D |
| Chip GPS, nav activo, «Subís aquí» | `--color-chip` | #DCEDEA |

El badge «Datos simulados» y el bus sin señal quedan en amarillo y gris: son avisos de estado, no marca.

El archivo maestro es [icon.svg](../public/icons/icon.svg). Para instalación se incluyen PNG de 180, 192 y 512 px con margen para el recorte del sistema. En los ejemplos de llegada, mantené visible la palabra «Ejemplo».

## Inventario al 14 de diciembre de 2026

| Área | Disponible en main (d15737e) |
| --- | --- |
| Acceso | Pasajero invitado y motorista con correo, contraseña y unidad asignada |
| Inicio | Favoritas guardadas en el dispositivo, acceso al mapa y estimaciones según la señal |
| Mapa | Leaflet, trazado, paradas, ubicación del pasajero, búsqueda de destino y sugerencia de subida y bajada |
| Llegada | Minutos estimados, paradas restantes, detección de paso y señal vencida a los 35 segundos |
| Motorista | Confirmación de ruta, GPS, detener envío, simulador manual y automático |
| Datos | Lectura de rutas, paradas, destinos y vehículos. Realtime sigue la unidad 1 |
| Instalación | Manifest, íconos y opción de instalación donde el navegador lo permite. Sin modo sin conexión |

## Cambios en revisión

- [#14](https://github.com/22Wilber22/SupaProject/pull/14) Espera del perfil del motorista.
- [#15](https://github.com/22Wilber22/SupaProject/pull/15) Nombres legibles y plantilla SQL.
- [#16](https://github.com/22Wilber22/SupaProject/pull/16) Recuperación de conexión.
- [#17](https://github.com/22Wilber22/SupaProject/pull/17) Pruebas y revisión de accesibilidad.
- Esta rama incluye el símbolo, la portada, los colores en ambos roles, el mapa y los íconos.

## Próximas decisiones

1. Validar en campo las paradas, horarios y variantes de la 102. El listado parcial aún no permite representar un trayecto completo.
2. Permitir elegir ruta y sentido antes de recomendar una parada. Hoy la app del pasajero usa la primera ruta.
3. Seguir varias unidades y estimar cuál llegará primero.
4. Evaluar reportes de ocupación y destinos turísticos después de validar los tiempos con dos teléfonos.
