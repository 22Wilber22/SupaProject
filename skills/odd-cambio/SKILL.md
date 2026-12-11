---
name: "odd-cambio"
description: "Aplica un cambio acotado de frontend o backend dentro de una ronda ODD. Usada por los especialistas del loop ODD."
---

# Implementación ODD

- Lee las reglas locales (CLAUDE.md, AGENTS.md, GEMINI.md) y confirma que la edición autorizada coincide con el estado recibido. Sigue los patrones del proyecto y conserva el trabajo previo.
- Primera ronda: el cambio mínimo que cumple los criterios. Rondas siguientes: solo hallazgos confirmados y fallos atribuibles al cambio.
- Detente y reporta si el alcance necesita ampliarse, un archivo tiene cambios previos en conflicto, o se requiere una acción destructiva o un despliegue.
- No abras rondas propias ni ejecutes la verificación final: el orquestador ejecuta y registra las pruebas.
- Devuelve: archivos, cambios, criterios cubiertos, dudas y comandos de prueba sugeridos.