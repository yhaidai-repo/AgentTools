# VaultCapture

Saves valuable session findings into vault drafts before an agent's context is compacted. The vault rules live in this module and are enforced in code.
PowerShell 7+, cross-platform, no dependencies.

## Layout

| Part | Knows about agents? | Role |
|---|---|---|
| `VaultCapture.psd1` (core module) | no | validates a capture against the vault rules, creates or appends a draft, logs the write |
| `vault-rules.json` | no | the rules: guidance for agents and draft constraints |
| `vault-capture.ps1` (CLI) | no | `rules` and `capture` for any agent or script |
| `Adapters/ClaudeCode/` | Claude Code only | `Stop` hook that tells the agent to save once its context is nearly full |

## Rules

`vault-rules.json`, or the file named by `VAULT_CAPTURE_RULES`.

- `guidance`: what agents must know before writing (shown by `rules` and in the hook message).
- `draft`: folder, name pattern, allowed sources, max lines, section names, default "To fill" bullet.

Vaults: any folder with `.obsidian` is one. The working directory's vault is found by itself; `-VaultRoot <path>` on any CLI command (or `VAULT_CAPTURE_VAULTS`, paths separated by `;`) names others, and `-Vault` takes a name or a path. The optional `vault-capture.config.json` (or `VAULT_CAPTURE_CONFIG`) lists vaults whose projects a chat in a repository should find.

## Session project

A project is a top-level vault folder whose `<key>-index.md` frontmatter has `repo:` (a path, optionally `(folder Sub/)`). Folders without `repo:` (e.g. app-generated `backlog/`) are not projects.
The caller's working directory picks the project: the one whose repository contains it. A git worktree resolves to its main repository. Then `vault` and `project` are filled in, and a capture for another project is rejected. Outside any project repository, the caller passes `vault` and `project`.

## CLI

```bash
pwsh -NoProfile -File vault-capture.ps1 rules              # rules + how to capture, for agents
pwsh -NoProfile -File vault-capture.ps1 rules -Format json
```

```bash
echo '{"vault":"work-projects","project":"pos","name":"pos-topic","title":"Topic","source":"session finding","target":"[[pos-index]]","captured":["fact"]}' | pwsh -NoProfile -File vault-capture.ps1 capture
```

Input JSON (stdin, or `-InputFile <path>`). `rules` and `capture` take `-Cwd` (default: where the command runs).

| Field | New draft | Append | Notes |
|---|---|---|---|
| `vault`, `project` | outside a project repository | same | filled from the working directory inside one |
| `name` | required | required | file name, kebab-case, unique in the vault |
| `title`, `target`, `source` | required | ignored | `source`: `user message`, `session finding`, `spec <id>` |
| `captured` | required | optional | bullets, one fact each |
| `sections` | optional | optional | `{ "Heading": ["bullet"] }` |
| `assumptions`, `toFill` | optional | optional | bullets |

Output: `{"ok":true,"mode":"created|appended|rejected","path":"…","errors":[]}`; exit code 1 when rejected.
An existing draft with the same name gets only the new bullets, in place. Rejected: unknown vault or project, another project than the working directory's, name clash with a verified note, note file paths instead of `[[note]]` links, appending to a non-draft or another project's draft, more than `maxLines`.

### Drafts waiting to be merged

```bash
pwsh -NoProfile -File vault-capture.ps1 drafts -Vault work-projects -PreferSource "session finding: powerloom"
pwsh -NoProfile -File vault-capture.ps1 is-draft -Vault work-projects -Name pos-topic -Name pos-other
```

- `drafts`: every note in the vault's `draft/` folder (name, title, project, captured, captureId, source, target, path, preferred; `captureId` is the GUID a capture writes into the front matter of a new draft and an append keeps, empty for a draft written without one), for a writer to verify and merge. Drafts whose `source` starts with `-PreferSource` come first, then the oldest `captured` first. A vault whose folder is missing (not mounted) is an error (`ok` false), not a vault with no drafts; `is-draft` reports it the same way.
- `is-draft`: `{"ok":true,"drafts":{"pos-topic":true,"pos-other":false}}`. `false` = no longer in `draft/` (merged or deleted). A caller waiting for drafts polls this.
- Both return `{"ok":false,"errors":[…]}` with exit code 1 for an unknown vault or a name that isn't a note name.

### Registers (open questions, known issues, facts)

```bash
pwsh -NoProfile -File vault-capture.ps1 register -Vault work-projects -Project pos -Kind questions
echo '{"vault":"work-projects","project":"pos","kind":"issues","title":"Short title","text":"1-3 lines","default":["bullet"]}' | pwsh -NoProfile -File vault-capture.ps1 register-add
```

- `register`: `{"ok":true,"records":[{"id":"OQ-001","title":"…","status":"Open","resolved":false}],"path":"…"}` from `<project>/<project>-open-questions.md` or `-known-issues.md`. Reads the AGENTS.md record layout and the older one (title as a bold line under `## OQ-001`).
- `register-add`: appends a record with the next id in the AGENTS.md layout (heading with id and title, `> **Open** · Created … · Updated …`, `**Question**`/`**Issue**`, optional `**Default**` and numbered `**Options**`). Returns `{"ok":true,"id":"OQ-009","path":"…"}`. The caller must have the user's yes (vault rule "ask the user first").
- Facts (`-Kind facts`, `<project>/<project>-facts.md`, ids `FACT-nnn`): a short claim proven right. `register-add` takes `title` (the claim; no `text`), an optional one-line `checkedIn`, a required `recheckAfter` date (`YYYY-MM-DD`; the caller works out the period, this module has no default) and an optional `date` (the day it is recorded, default today: the caller sends both from one clock reading) and writes `## FACT-001 <claim>`, `> **Current** · Created … · Updated … · Re-check after …` and an optional `**Checked in**: …` line. The register note is created with the first fact (the project's folder must exist); `register` on a project without one returns no records. Only the user confirms a fact: callers add one after the user's yes (PowerLoom's `fact_propose` asks the user first).

## Claude Code adapter

`Invoke-ContextLimitHook.ps1`, a `Stop` hook. Settings in `context-limit.config.json` (`VAULT_CAPTURE_CONTEXT_LIMIT_CONFIG` overrides):

| Key | Meaning |
|---|---|
| `warnAtPercent` | context fill that triggers the warning (70) |
| `transcriptTailLines` | transcript lines read to find the last assistant turn |
| `markerTtlMinutes` | after this, a session still over the limit is warned again |
| `stateFolder` | marker files (one per session) and `warnings.jsonl` (one line per warning) |

After each turn the hook reads the context size from the transcript (last main-conversation assistant turn: input + cache + output tokens). At the limit it blocks the stop once with `{"decision":"block","reason":…}`; Claude gets the rules and capture command, saves, and stops. The marker is cleared when the context drops below the limit (after compaction), so the next cycle warns again. Never blocks while `stop_hook_active`; errors let Claude stop.

**The window is never hardcoded** (Anthropic changes the defaults); `warnAtPercent` is the only threshold setting. The hook resolves the compaction window the way Claude Code does, first hit wins:

1. env `CLAUDE_CODE_AUTO_COMPACT_WINDOW` (`400000`, `400k`, `1M`).
2. `autoCompactWindow` settings, file by file: `<cwd>/.claude/settings.local.json`, `<cwd>/.claude/settings.json`, then the user's `settings.json` (`CLAUDE_CONFIG_DIR`, else `~/.claude`). In each file `modelSettings.<model>.autoCompactWindow` comes before the top-level `autoCompactWindow`; the model key is the exact model name or the longest key it starts with. `"auto"` or a missing value moves on. Assumption: the per-file order follows Claude Code's settings precedence (a higher file's top-level value beats a lower file's `modelSettings`); not verified against Claude Code.
3. A learned compaction point: the last `compact_boundary` entry with `trigger: auto` in the transcript (`compactMetadata.preTokens`) is stored per model in `<stateFolder>/compact-points.json` and used by sessions that have not compacted yet. The transcript format is internal to Claude Code and may change.

With a window from 1 or 2, `CLAUDE_AUTOCOMPACT_PCT_OVERRIDE` (1-100), when set, scales it (learned points are real trigger points and are not scaled).

When none gives a window the hook does not warn. It logs `{"reason":"threshold unknown",…}` once per session to `warnings.jsonl` (marker `<session>.unknown`). Each warning logs `windowSource`, and the block reason names it.

Hook in `~/.claude/settings.json`:

```json
"Stop": [
  {
    "hooks": [
      {
        "type": "command",
        "command": "pwsh -NoProfile -NonInteractive -File \"D:/Projects/AgentTools/VaultCapture/Adapters/ClaudeCode/Invoke-ContextLimitHook.ps1\"",
        "timeout": 30
      }
    ]
  }
]
```

`Invoke-PreCompactHook.ps1` (with `pre-compact.config.json`) is kept but not used: a blocked `PreCompact` shows its message to the user, not to Claude, so the agent never saves.

Other agents: call `Get-CaptureInstruction` (or `vault-capture.ps1 rules`) from their own pre-compaction hook, or run `rules` and `capture` by hand.

## Tests

`Invoke-Pester ./Tests` (Pester 5+).
