# Skills compartidas

Reglas y flujos de trabajo para usar con Claude, Codex y Gemini sobre este proyecto.
Cada carpeta contiene un `SKILL.md`. Invocá la que necesites por su nombre.

## Índice
- **clean-code** — Principios de código limpio (nombres, funciones, SRP/OCP/DIP, errores, TDD, smells).
- **ub-mode** — Make it Work → Make it Right → Practice.
- **ponytail** — El cambio más pequeño que resuelve (YAGNI).
- **grilling** — Entrevista implacable para estresar un plan o arquitectura.
- **caveman** — Respuestas ultra-concisas sin perder contenido técnico.
- **odd-loop** — Coordina un cambio autorizado: implementación → pruebas → auditoría separada → corrección (hasta 3 intentos).
- **odd-cambio** — Aplica un cambio acotado de frontend o backend dentro de una ronda ODD.
- **odd-auditoria** — Audita en solo lectura el diff y las pruebas; veredicto APROBADO / CORREGIR / BLOQUEADO.

## Cómo usarlas con cada herramienta
- **Claude Code / Claude:** se cargan como skills si subís cada carpeta a tus skills; o pegá el contenido del SKILL.md como instrucción.
- **Codex / Gemini:** no tienen sistema de skills nativo igual. Referenciá el archivo en tu prompt, por ejemplo:
  "Seguí las reglas de ./skills/clean-code/SKILL.md para este cambio."
