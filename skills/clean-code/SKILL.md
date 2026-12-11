---
name: "clean-code"
description: "Principios de código limpio (nombres, funciones, SRP/OCP/DIP, errores, TDD F.I.R.S.T., smells) para escribir, refactorizar y revisar código. Usar con /clean-code o al pedir código limpio."
---

# Clean Code

Resumen propio de principios asociados a Robert C. Martin. No reproduce el libro.

Aplica a código nuevo y al que tocas (Boy Scout: deja el área tocada un poco mejor, sin ampliar el alcance). Con ponytail activo, ponytail decide el tamaño del cambio; clean-code decide cómo se escribe.

## Nombres
- Revelan intención; sin abreviaturas raras, sin codificar tipos.
- Clases = sustantivos, funciones = verbos. Una palabra por concepto en todo el código.
- Largo proporcional al alcance.

## Funciones
- Pequeñas, hacen una cosa, un nivel de abstracción.
- Pocos argumentos (0–2 ideal); sin flags booleanos que bifurcan.
- Sin efectos secundarios ocultos. Separa comandos de consultas.
- Sin duplicación (DRY), pero no abstraigas antes de la 2.ª–3.ª repetición.

## Comentarios y formato
- El código se explica solo; comenta solo el porqué.
- Borra código muerto y comentado. Sigue el formato del proyecto.

## Diseño
- SRP: una razón para cambiar. OCP: extender sin modificar donde ya hay variación real. DIP: depender de abstracciones en los límites (I/O, red, BD).
- Ley de Demeter: no encadenes a través de objetos ajenos.
- Objetos esconden datos y exponen comportamiento; estructuras de datos exponen datos.

## Errores
- Excepciones/resultados tipados, no códigos mágicos. No devuelvas ni pases null si hay alternativa.
- Mensajes con contexto. Aisla el manejo de errores de la lógica.

## Pruebas
- TDD cuando aplique. Pruebas F.I.R.S.T.: rápidas, independientes, repetibles, auto-verificables, oportunas.
- Un concepto por prueba; código de prueba tan limpio como el de producción.

## Smells a señalar en revisión
Duplicación, funciones largas, demasiados argumentos, flags, nombres engañosos, código muerto, números mágicos, condicionales negativos o anidados profundos, envidia de features, acoplamiento oculto, pruebas faltantes en límites.

En revisión: cita archivo:línea, el smell y la corrección concreta.