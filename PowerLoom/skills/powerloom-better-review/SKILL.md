---
name: powerloom-better-review
description: Compatibility name for the merged PowerLoom code-review skill. Use only when an older configuration or saved prompt still requests this name.
metadata:
  replaced-by: powerloom-code-review
  category: review
---

# Compatibility name

The review instructions are maintained in `powerloom-code-review`. Load that skill with `skill_get` and follow it;
if it is already loaded, continue with it. This file contains no separate review rules.

New configurations and prompts should request only `powerloom-code-review`.
