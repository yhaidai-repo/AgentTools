---
title: Maintenance guide for agents
type: meta
audience: [agent]
status: current
last_verified: {{date}}
tags: [meta]
---
# Maintaining this vault

Doc storage for the projects of this vault. Obsidian vault = `{{vaultPath}}`. Entry point: [[index]].
Other vaults are separate: no links, relations or shared notes between vaults.

## Instruction maintenance
- This `AGENTS.md` belongs to the vault. PowerLoom creates it only if missing; edits here survive
  PowerLoom restarts and redeployments. Keep vault-specific instructions here.
- Read `POWERLOOM.md` for PowerLoom workflows, tools and the ownership/update rules for its managed files.
  When changing instructions, follow its "Maintaining these instructions" section.

## Hierarchy
```
{{vaultPath}}/ common: AGENTS.md, CLAUDE.md, index.md, www-log.md, draft/;
│              PowerLoom's MCP entry: .mcp.json (Claude Code), .codex/config.toml (Codex)
└── <key>/                  one project
    ├── <key>-index.md          project entry: repo path, feature table
    ├── <key>-known-issues.md   <key>-open-questions.md   <key>-glossary.md
    ├── <key>-facts.md          created with the project's first fact
    └── <feature>/              all notes of one feature (business + tech)
```
- New project → `<key>/` with the 4 `<key>-*` registers, plus a row in [[index]].
- New feature → folder under its project, plus a row in `<key>-index`.
- Cross-project links: put `[[note]]` in `related`, plus a row in the [[index]] **Relations** table.
- Note file names are unique across the whole vault, so `[[name]]` needs no path. Prefix with the project key on a clash.

## Ask, don't assume
- Not enough information to do the task correctly → **ask the user first** instead of guessing.
- Make as few assumptions as possible. Record every assumption you do make: tag it `(assumption)` inline, or list it under `## Assumptions` in the note, and tell the user about it in your reply.

## What went wrong
- Log misses and complaints in [[www-log]]; the format and tool are in `POWERLOOM.md`, "Vault notes PowerLoom reads".
- After the user corrects you, *propose* a WWW record; write it only after a yes.

## Be short
- Short notes, short answers. Bullets and tables, no padding, no repeated context.
- Target ≤ 80 lines/file. Split by feature scope before growing.

## Adding new information
**No research.** Record only what is already in your context (user messages, pasted specs, earlier findings). Research only when the user asks, or when a job fills a draft.

| What | Action |
|---|---|
| New information with no verified home | Note in `draft/` (template in `POWERLOOM.md`, "Vault notes PowerLoom reads"). Don't merge it into verified notes. |
| New term | Add it to the project glossary yourself. |
| New known issue | **Ask the user first.** Add to `<key>-known-issues` only after a yes. |
| New open question | **Ask the user first.** Add to `<key>-open-questions` (or the feature's question file) only after a yes. |
| User answers an open question | Close the record as `POWERLOOM.md`, "Vault notes PowerLoom reads" says, and update the affected notes. |

## Facts
A **fact** is a short claim proven right, kept in `<key>-facts.md` as `FACT-nnn` (ids stable, never renumbered or deleted). Record layout:
`## FACT-001 <claim>`, then `> **Current|Stale|Retired** · Created … · Updated … · Re-check after YYYY-MM-DD`, an optional `**Checked in**: <file, symbol or note>`
line and, for a Stale fact, `**Stale because**: …`. Treat a Current fact as trusted knowledge; a Stale one is in doubt. **Propose** a fact to the
user and write it only after a yes (in PowerLoom: `fact_propose`), also one the user only states or with evidence in part (say what is missing), and never keep it only in your own memory; the vault review re-checks a fact only after its `Re-check after` date.

## Rules
- **One fact, one place.** Link, never copy. Business notes summarise; tech notes hold the detail.
- **Cite symbols, not line numbers.**
- **Stable IDs** per project: issues `KI-nnn`, questions `OQ-nnn`, facts `FACT-nnn`, feature-local prefixes allowed (e.g. `FTQ-nnn`). Never renumber or delete; set `status`. Cross-project reference: `[[<key>-known-issues#KI-001]]`.
- **Record layout** for issues, questions and WWW records: `POWERLOOM.md`, "Vault notes PowerLoom reads".
- **Mark certainty.** A claim is code-read unless tagged `(inferred)` or `(runtime-verified)`.

## Frontmatter (every non-draft note)
```yaml
title: string
project: <key>           # omit for common root notes
type: business | tech | feature | issues | questions | facts | glossary | meta
audience: [dev, agent, business]
scope: string            # = feature folder; omit for project registers
status: current | needs-review | stale
confidence: code-read | inferred | runtime-verified
last_verified: YYYY-MM-DD
verified_against: "git <sha> @ <repo path>"
sources: [paths relative to the project repo]
symbols: [key classes/methods]
related: ["[[note]]"]
tags: [<key>, ...]
```

## Verification (only when asked, or by a job)
1. Repo path comes from `<key>-index` (`repo:`). Drift: `git -C <repo> diff --stat <sha> HEAD -- <sources>`.
2. No diff → leave the note. Diff → re-read, edit, then bump `last_verified` / `verified_against` (only after re-reading).
3. Can't re-verify → `status: needs-review`. Issue fixed → `Status: fixed (date, commit)`.
<!-- Maintenance provenance: preserve existing Created in / Updated in lines on WWW, KI and OQ records.
When recording or changing one, supply known PBI/task/chat ids to PowerLoom; never invent unknown ids.
Actual chat ids take precedence over MCP session ids. -->
