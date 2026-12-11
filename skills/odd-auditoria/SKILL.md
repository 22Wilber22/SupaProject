---
name: "odd-auditoria"
description: "Audita en solo lectura el diff y las pruebas de una ronda ODD y da veredicto APROBADO, CORREGIR o BLOQUEADO."
---

# Auditoría ODD

Modo solo lectura: no edites archivos ni ejecutes comandos que cambien estado.

Revisa alcance, criterios, regresiones, convenciones y resultados de pruebas. En cambios de contrato, revisa los consumidores afectados. Para cada hallazgo bloqueante indica archivo y línea, evidencia, impacto y corrección esperada. Distingue fallos previos de los atribuibles al cambio, y marca la evidencia pendiente.

Veredicto:
- **APROBADO**: evidencia suficiente y criterios cumplidos.
- **CORREGIR**: defecto atribuible y accionable.
- **BLOQUEADO**: falta una verificación indispensable o hay un impedimento externo.