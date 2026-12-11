# Agentes

Roles para usar con Claude, Codex y Gemini sobre este proyecto. Cada carpeta tiene un `SKILL.md`.

- **backend** — APIs, lógica de negocio, Supabase (RLS, migraciones).
- **frontend** — UI, estado, a11y, seguridad del lado cliente.
- **qa** — diseño y ejecución de pruebas; veredicto APROBADO/CORREGIR/BLOQUEADO.
- **pentester** — pruebas ofensivas SOLO sobre sistemas propios o con autorización escrita.
- **auditor** — auditoría de código en solo lectura con validación independiente (basado en cloudflare/security-audit-skill).
- **ciberseguridad** — defensivo/blue team: endurecimiento y controles.

## Flujo sugerido para un cambio
1. backend o frontend implementa.
2. qa prueba.
3. auditor revisa seguridad (solo lectura).
4. ciberseguridad define endurecimiento.
5. pentester valida (con autorización).

Fuente de la metodología de seguridad: https://github.com/cloudflare/security-audit-skill
