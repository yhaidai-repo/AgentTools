---
name: powerloom-demonstration
description: Use when documenting a user or support workflow from a local DevHub stack or remote URL; plan observations, inspect screenshots and prepare a portable publication package.
metadata:
  audience: agent
  category: testing
---

# Demonstration authoring
Read [guideline.md](guideline.md) and use [page-template.md](page-template.md).
Observe the requested build and workflows; separate runtime evidence from code-supported rules.
Only inspected, approved screenshots and GIFs enter the package. Screenshots are masked before you see them, and sensitive values (hostnames, server names, names, secrets, addresses and what the vault adds) are hidden too; remove remaining values with solid regions (blur is not removal). Secret substitution in tool text does not redact pixels.

## Rendered GIFs
Write a scenario for render_demonstration_gif instead of recording steps. Composition, timing, cursor and approval are PowerLoom's; yours are the steps and the stated end state.
- One workflow, 3–8 steps from a known page to its visible result; no navigation tour.
- Targets as a reader sees them: `{ "role": "button", "name": "Save" }`, `{ "label": "Package hosts" }`, `{ "text": "Sandbox" }`. Each must match one visible element; check names in a browser_snapshot first.
- Add a `wait` for the text a save or load shows before the next step. Captions are short imperatives (at most 80 characters).
- `endState.visibleText` is what proves the result (a success message, the new value); `path` when the page matters.
- Run against the demo vault (the task's start cookies); demo data only, never a secret. Renders change that data: make the scenario repeatable, or reset the vault with the seed script.
- An app behind a login: `signIn` with `fields` (`{ "target": { "label": "Password" }, "valueName": "app-dev-password" }`, names from `list_secret_names`) and `signedInText`; it runs before the first frame. Demo accounts on demo data only: the gate can't recognise personal data on screen.
- A gate failure lists the step or check that failed: fix that and render again.
Ready guide and published page are independent states. The author prepares a publisher handoff and does not write Confluence.

## Instruction maintenance
- Readers: Demonstration agent; any authoring or publishing chat that explicitly loads this skill.
- Owner/authoritative source: PowerLoom maintainers; this repository directory and packages/agents/prompts/demonstration.md.
- Edit here for durable shared policy; the guideline and template have one source each. The agent explicitly loads this skill.
- Deployment ships repository instructions. A prompt or skill edited in the UI runs until a deployment ships a changed version of it, which then replaces the edit (kept in its history); skill files are loaded from the configured skill folders.
- Database checkpoints/results preserve the observed guideline revision. Restart/deploy does not rewrite old packages or grant publication permissions.
