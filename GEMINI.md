# Instrucciones del proyecto

Estas reglas aplican para Claude, Codex y Gemini al trabajar en este proyecto.

## Skills y agentes
- Reglas de código y flujos: `./skills/` (clean-code, ub-mode, ponytail, grilling, caveman, odd-loop, odd-cambio, odd-auditoria).
- Roles: `./agents/` (backend, frontend, qa, pentester, auditor, ciberseguridad).

## Control de versiones (Git) — obligatorio
- **Repositorio:** https://github.com/22Wilber22/Project-SupaBase.git

### Antes del MVP
- **Cada vez que se termina una función, se sube.** Función terminada = compila, pasa sus pruebas y cumple su criterio de aceptación.
- Flujo por función terminada:
  1. `git add -A`
  2. `git commit -m "feat: <qué función se terminó>"`
  3. `git push`
- Un commit por función. Mensajes claros en presente: `feat:`, `fix:`, `refactor:`, `test:`, `docs:`.
- No subir código a medias ni que rompa el build.
- No subir secretos (`.env`, llaves). Verificá el `.gitignore` antes del primer push.

### Al tener el MVP
- La rama principal (`main`) queda como lo **funcional y estable**. No se tocan directo.
- Todo cambio nuevo va en su propia rama, para no arruinar lo que ya funciona:
  1. `git checkout -b feat/<nombre-del-cambio>`
  2. Trabajar y commitear en esa rama.
  3. `git push -u origin feat/<nombre-del-cambio>`
  4. Abrir Pull Request hacia `main`.
  5. Pasar QA + auditoría (ver `./agents/`) antes de hacer merge.
  6. Merge a `main` solo cuando está probado. Si algo falla, se arregla en la rama, no en `main`.
- Nombres de rama: `feat/...`, `fix/...`, `refactor/...`.
- Mantené `main` siempre desplegable.
