# Revisión básica: carga, nombres y recuperación de conexión

Fecha: 11 de diciembre de 2026 (El Salvador).

- Carga del perfil: `role=status`, `aria-live=polite`, `aria-busy=true`; no se anuncia falta de unidad durante una consulta pendiente.
- Conexión: carga y reconexión con `role=status`; errores con `role=alert` y texto explicativo. No dependen solo del color.
- Reintentar: botón HTML nativo, nombre visible, `type=button`, enfocable. Pruebas DOM de foco y clic en temas claro/oscuro y recuperación de perfil.
- CSS existente: `.btn` tiene altura mínima de 44 px; foco visible de 3 px y separación de 2 px, con variante oscura. No se cambiaron colores ni dimensiones.
- Contraste: pruebas calculan >= 4.5:1 leyendo los valores actuales del CSS para `.muted`/`.card`, `.muted-dark`/`.card--dark`, `.btn--primary`, `.btn--mint` y `.alert--error`.
- Nombres: texto legible en la capa de datos; no se agregan controles ni etiquetas redundantes. Cobertura de nombres vacíos y placeholder en PR #15.

## Alcance y límites

Verificado por inspección del código/CSS y tests DOM en jsdom. No es una certificación WCAG. No se verificaron lector de pantalla real, navegación Tab/Enter en navegador, zoom al 200%, ancho móvil ni captura comparativa del Figma. El foco después de reemplazar el botón por la carga no se mueve automáticamente; el aviso usa una región viva.

No se hicieron solicitudes a Supabase real. Los tests simulan respuestas HTTP, fallos y estados Realtime; no validan infraestructura ni políticas de base de datos.
