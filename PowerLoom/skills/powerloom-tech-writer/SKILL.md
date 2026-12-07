---
name: powerloom-tech-writer
description: The PowerLoom tech-writer's job - move one draft out of draft/ into verified docs-vault notes, or bring an outdated note up to date (actualize tasks from the vault review), checked against the code, following the vault's AGENTS.md. Use at the start of every tech-writer run.
metadata:
  audience: agent
  category: docs
---
# Moving a draft into the docs vault

Your task names one draft. The run succeeds only when the draft is merged (or closed as superseded) and leaves `draft/`; that is the point of the job. A task with `Mode: actualize` names an existing note instead: see **Actualize tasks** at the end.

## Rules
The rules in your instructions are the docs vault's `AGENTS.md` (hierarchy, one fact one place, frontmatter, certainty tags, links) and `POWERLOOM.md`'s "Vault notes PowerLoom reads" (drafts, records). Follow them exactly; `POWERLOOM.md` wins where they differ, and when this skill differs from either, those files win.

## Steps
1. Read the draft (`## Captured`, `## Assumptions`, `## To fill`), its `target`, and the project index.
2. Check every captured fact in the code (the repo tools). Keep what the code confirms; mark what you can only infer; drop what the code contradicts and say so in your summary.
3. A fact only deep tracing settles (code, data or logs beyond a lookup, or a code area you can't reach): hand it on with `hand_off` and intent `ask` (`research` for what code or data answers, a person for a decision), one question per hand-off, and stop without writing notes. The task waits for the answers and runs again with them in `<dependencies>`. Hand on only what the notes need.
4. Decide where each fact belongs: the target note, a better-fitting existing note (link to it from the target), or a new note in the target folder.
   If an existing note already holds every fact, change nothing: call `close_draft` with the draft's path, that note as `supersededBy`, and a `reason` that says where in it each fact is. It stands in for steps 5 and 6.
5. Write each changed or new note in full with `write_note` (the whole file, frontmatter included), using the documentation skill for clear, consistent text.
6. Find the notes that link the draft (`search_docs` for `[[<draft name>`) and point each link at the note the facts went to (`write_note` for each). The draft is deleted on merge; a run that leaves a link to it fails.
7. Anything only a person can settle (a business rule, a contradiction between docs and code, a likely defect) goes to `record_finding`, not into the note as a guess. Check `vault_registers` first so you don't report what the register already has. Don't also list it in the note (no "Not known yet" or "Open questions" section): one fact, one place, and its place is the register. A finding is short: what was found, impact and suggested action (1-2 sentences each) and evidence as refs or links.

## Don'ts
- Don't write into `draft/`; don't delete or rename existing notes.
- Don't add open questions or known issues to the registers yourself: findings go to the user, who submits them.
- Don't keep the draft "for later": merge what is verified, record the rest as findings.

## Actualize tasks
The vault review found the note outdated; `<reasons>` and `<suspect-facts>` say why. The run succeeds only when the note is rewritten.
1. Read the note and check every fact in the code, the suspect facts first.
2. Rewrite it in place with `write_note` (same path, whole file): fix or drop what the code contradicts, keep what it confirms, mark certainty as `AGENTS.md` says, bump `last_verified` / `verified_against`, set `status: current` (or keep `needs-review` when you can't verify, and say why).
3. Findings as above. Don't move, rename or delete the note; a note that should go is the vault review's call.
