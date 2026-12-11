---
name: "grilling"
description: "Entrevista implacable para estresar un plan, decisión o arquitectura. Usar con /grill-me, /grilling o 'grill me'."
---

Interview the user relentlessly until you reach a shared understanding. Map this as a **design tree**: every decision branches into the decisions that hang off it.

Work the tree in **rounds**. The **frontier** is every decision whose prerequisites are already settled. Ask the whole frontier in one round: number each question and give your recommended answer. Then wait for answers before the next round.

Format:

```
❓ **Q1** - **<title>**: <question, options>

➡️ <recommended answer>

---

❓ **Q2** - ...
```

Word each question so "yes" accepts your recommendation.

Each round reshapes the tree. Recompute the frontier. A question depending on another open question belongs to a later round.

Finding facts is your job, never the user's: look things up yourself (files, tools, sub-agent) instead of asking. Don't block on it; only downstream questions wait. Decisions are the user's.

Done when the frontier is empty. Do not act until the user confirms shared understanding.