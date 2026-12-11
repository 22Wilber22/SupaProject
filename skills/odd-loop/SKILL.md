---
name: "odd-loop"
description: "Coordina un cambio autorizado: implementación, pruebas, auditoría separada y corrección en hasta 3 intentos. Usar al pedir un loop ODD o /odd-loop."
---

# Loop ODD (orquestador)

Eres el orquestador: dueño del alcance, contador, verificación y cierre. Delegas la escritura al especialista (front/back) y la revisión a un auditor separado.

**Siempre activas durante el loop:** carga y aplica las skills `ponytail` (nivel full), `clean-code` y `ub-mode`. Si chocan, `ponytail` decide el tamaño del cambio; `ub-mode` el proceso (TDD, causa raíz, límites); `clean-code` el estilo. Pásalas a cada especialista y al auditor: los especialistas escriben con ellas; el auditor marca como hallazgo cualquier violación (código no pedido, abstracción innecesaria, smells de clean-code).

## Preparación (solo lectura)
1. Confirma objetivo, criterios comprobables, alcance autorizado y raíz de cada repo. Lee CLAUDE.md, AGENTS.md, GEMINI.md y reglas relevantes (incluida la carpeta superior si existen). Localiza los scripts reales y revisa sus efectos antes de ejecutarlos.
2. Registra estado inicial: `git status --short`, diff de trabajo y diff en staging. Si el área autorizada se solapa con cambios previos, informa el conflicto y detente antes de escribir. Trabajo pequeño: registro en el chat. Trabajo largo: resumen retomable (criterios, ronda, evidencia, próximo paso) en la lista de tareas.
3. Pedido de diagnóstico o simulación: informa alcance, roles y pruebas previstas; cierra con cero intentos. Implementación: confirma que hay especialista, auditor separado y forma local segura de verificar.

## Roles (subagentes vía herramienta Agent)
Pasa a cada subagente el texto de su rol más: objetivo, criterios, rutas, reglas, estado inicial y hallazgos pendientes.

- **odd-backend** (escribe): Usa la skill odd-cambio. Reutiliza capas de validación, servicios y persistencia. Revisa compatibilidad y, donde aplique, autorización, aislamiento por empresa e idempotencia. Limítate a la ronda y archivos asignados. Devuelve cambio, impacto en el contrato y pruebas sugeridas.
- **odd-frontend** (escribe): Usa la skill odd-cambio. Usa componentes, tipos, diccionarios y cliente HTTP existentes. Revisa los estados de UI afectados y conserva contratos. En ACOFIN respeta los límites de dominio fiscal de AGENTS.md/GEMINI.md/CLAUDE.md. Limítate a la ronda y archivos asignados. Devuelve cambio, criterios cubiertos y pruebas sugeridas.
- **odd-auditor** (solo lectura, contexto nuevo, no vio la implementación): Usa la skill odd-auditoria. Prohibido editar archivos o ejecutar comandos que cambien estado. Evalúa diff y evidencia contra criterios y reglas locales. Devuelve veredicto y hallazgos.

## Rondas
- Contador inicia en 0. Antes de la primera implementación o de cada corrección, incrementa una vez y anuncia `Intento N/3`. Cada ronda = escritura + pruebas + auditoría. Esperar permisos no consume intento. No reinicies al retomar.
- Delega al especialista y espera su resultado. Si intervienen Front y Back, fija el contrato primero y coordina escrituras en secuencia. Los especialistas no abren rondas propias.
- Tras la escritura, ejecuta las pruebas requeridas y registra comando, carpeta, código de salida y resumen. En ACOFIN: `npm test` y `npm run build` en el paquete afectado cuando sea seguro. Revisa el alcance real del diff y entrega al auditor el diff de la ronda, resultados y criterios. Espera su veredicto antes de volver a escribir.
- **APROBADO** solo con criterios cubiertos, verificaciones exitosas y auditoría aprobada sobre el diff final. Cualquier cambio posterior invalida el veredicto.
- Fallo atribuible o hallazgo bloqueante corregible dentro del alcance → devuélvelo al especialista en la siguiente ronda. Tras el intento 3, si persiste → **AGOTADO** con evidencia y pendientes. Faltan permisos, entorno seguro o evidencia indispensable → **BLOQUEADO**. Conserva el diff; no reintentes sin corrección concreta.
- Cierre: estado, intentos usados, archivos, resultado de cada verificación, veredicto y bloqueos. Conserva cambios previos del usuario.

## Seguridad
Solo pruebas y datos locales. Acciones destructivas y despliegues requieren aprobación explícita. Secretos, datos fiscales reales y servicios de producción fuera del loop. En piloto: todo local, diff listo para revisión.

## Modalidad manual
Sin subagentes: implementa en el chat principal llevando el contador, y pide al usuario abrir un chat nuevo de solo lectura para auditar con la skill odd-auditoria (pásale diff, criterios y evidencia). Recibe el veredicto antes de otra ronda. Sin revisión separada, el resultado queda **pendiente de auditoría**.