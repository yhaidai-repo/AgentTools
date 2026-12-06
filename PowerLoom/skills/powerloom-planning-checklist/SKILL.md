---
name: powerloom-planning-checklist
description: "How the PowerLoom planning agent plans a PBI or a task with GSD: choosing the mode by complexity (plan_mode: trivial, medium, large) and its recipe, answering GSD's questions from evidence, telling assumptions from blockers, checking the plan, write_plan, the review hand-off and estimates (record_estimate). Use when starting a planning task, before the first GSD command."
metadata:
  audience: agent
  category: planning
---

# Planning checklist

## Choose the mode (first, before any GSD step)
Decide after the first two points of "Before GSD runs", from the PBI or task, its answers and the code you read:
- **trivial** = all of: ≤2 source files (tests not counted), ≤3 ACs, no new module, no public/API contract, schema, migration, config shape, auth or permission change, one repo, every change named as file + symbol.
- **medium** = ≤6 files, ≤6 ACs, ≤1 new module, internal contract change only with all consumers in the repo, no migration/backfill/cross-repo/security impact.
- **large** = the rest.
- When unsure, the larger mode. A PBI's bug (child item) takes at least medium.
- On the complexity scale under Estimates: trivial is 1–2, medium 2–3, large 3–5. When the score and the rubric disagree, the rubric decides; the estimate's complexity names the mode's range.
- Call `plan_mode({mode, reason})` before any GSD step (Skill, `gsd-tools`, sub-agent); the reason names the rubric facts (files, ACs, contracts). Call it again only to raise (trivial → medium → large), with the new reason; never lower.
- Never call `gsd-quick`, `gsd-fast` or `gsd-execute-phase` in planning: they build code. Codex reaches a GSD workflow by its file (`.codex/gsd-core/workflows/<name>.md`), and starts each `Agent(subagent_type=…)` as the "GSD roles on Codex" section says.

### trivial — no sub-agents, no GSD Skills (about 40 turns / 3 USD)
1. `node .claude/gsd-core/bin/gsd-tools.cjs query init.quick "<one-line goal>"`: take `quick_id` and `task_dir`, then `mkdir -p` the `task_dir` (init creates nothing). A re-run with a `.planning/quick/<id>-<slug>/` folder reuses it, with no new init.
2. Write `<task_dir>/<quick_id>-PLAN.md` yourself in GSD's quick format: frontmatter with `files_modified`, `requirements` (the ACs) and `must_haves.truths` (one per AC); `<objective>`; 1–2 `<task type="auto">` with `<files>`, `<action>` (file + symbol), `<verify>` (the test command or check), `<done>`.
3. `write_plan` with checker `not-run` and `quick_task` = that folder.

### medium — the quick planner alone (about 100 turns / 10 USD)
Steps 2–5 of GSD's `workflows/quick.md` (`.claude/gsd-core/workflows/quick.md`, or `.codex/…`), changed as follows; skip everything else in it (branching, worktree isolation, the ROADMAP check, executor, STATE.md, its commits):
1. `init.quick` as in trivial (a re-run reuses its `.planning/quick/*` folder), then `node .claude/gsd-core/bin/gsd-tools.cjs query agent-skills gsd-planner`.
2. `Agent(subagent_type="gsd-planner")` with quick.md's Step 5 prompt: `**Mode:** quick-full`, `.planning/PBI.md` in `<required_reading>` instead of STATE.md, the `agent-skills` output pasted where the prompt has it (so the code rules reach the planner), the quick-full constraints (`must_haves`; each task `files`, `action`, `verify`, `done`) and output `<task_dir>/<quick_id>-PLAN.md`. Tell it: no STATE.md, PROJECT.md or ROADMAP.md exist, create none and don't offer to; `requirements` are the PBI's ACs.
3. The plan-checker loop of `workflows/quick/steps/plan-checker-loop.md`, 2 rounds at most (with `query agent-skills gsd-plan-checker`). Issues left after round 2: `write_plan` with verdict `issues` and list them; GSD's "Force proceed / Abort" offer is not asked. A `## REVISION_CONFLICT` is a question for the person, not another round.
4. `write_plan` with the checker's last verdict and `quick_task`.

### large — today's path
The prompt's GSD steps (new-project, discuss-phase, plan-phase) and every section below, with today's limits.

### Limits and raising the mode
- Near the turn or USD hint: `write_plan` with what you have (open items in the review package), or raise the mode if the work has outgrown it.
- Raise when planning finds what the mode excludes. To at least medium: a third source file, a fourth AC, a new module, any change trivial excludes, a change you can't name as file + symbol. To large: a seventh file or AC, a second new module, a public/API contract, a contract with a consumer outside the repo, a migration or backfill, cross-repo or security impact (auth, permissions), or a planner that needs more than one plan or 3 tasks.
- After a raise, follow the new mode's recipe from its first step; keep the PLAN.md drafts only as notes.
- "Answering GSD" applies to large only. "Checking the plan" holds for every mode; in trivial and medium, check the plan against the PBI's ACs instead of REQUIREMENTS.md and waves.

## Before GSD runs
- Restate the goal of the PBI or task and its acceptance criteria in a few lines; the plan must cover each criterion as a requirement. A task without criteria: say so and list the ones you assume.
- A PBI: read the research results' code and docs locations yourself; confirm they still say what the result claims. A task has no research results: its questions and answers, and the repo itself, are your sources.
- List what you still don't know. For each: does the result depend on it? Yes → question. No → assumption.
- Root cause confirmed (config, infra or a broken pipeline) → the first phase is "fix the root cause only". Each extra phase names the symptom left, with evidence.

## Bugs of a PBI (child items, PBI work only)
- Plan only the fix, on top of the parent's plan in `<parent-pbi>`, on the parent's branch (or the item's own, when it has one). No re-plan of the parent.
- Name the parent's plan or task each fix amends; the tests cover the bug's reproduction and the parent's criteria it touches.

## Answering GSD
- `--assumptions` first: each assumption gets a source (PBI, answer, doc, file and symbol) or becomes a question or an assumption you list.
- After `--auto`: read the phase's DISCUSSION-LOG.md. Each `[auto]` choice is one GSD took without anyone; keep it only with evidence or when it is a style default.
- Style default (keep, list as assumption): naming, file placement, test layout, log wording, the repo's usual pattern.
- Never an assumption: behaviour the user sees that no source decides; ask it with `user_decides: true`.
- Blocker (question, intent ask): business rules, limits and thresholds, data shapes from outside the repo, other teams' contracts, scope cuts, a backfill or any change to historic data.
- One question per fact, with the options and GSD's recommendation; never a question `<existing-items>` already answers.

## Checking the plan
- Every requirement in REQUIREMENTS.md is covered by a plan (`planning inspect`, or write_plan's "Not covered" line).
- Waves: plans in one wave touch different files; a plan that needs another's output is in a later wave.
- Each task names real files and symbols you or GSD read; a task nobody verified is an assumption.
- Prefer extending what exists (helpers, base classes, patterns in the same repo) over new code.
- The checker's last return is recorded as is; open issues go into the review package, never hidden.

## Risks and rollout
- Think: data migration, backwards compatibility, concurrency, performance, security, other consumers of a changed contract.
- Each risk in the plans' threat register gets a concrete mitigation (test, flag, migration step), not "be careful".
- What switching the change on does to existing data, projections and counters; post-deploy checks with their query.

## Tests
- One check per acceptance criterion at least, plus edge cases and each risk's check, in the plans' `<verification>`.

## Review hand-off
- `<run-config>` first: approval `ask` hands the review below; `auto` hands none. Next step `agent` hands the implementation task; `flow` leaves it to the flow.
- Gate approve, to a person, no steps: the answers are fixed (approve | changes; ok | corrections).
- The package lists: what the plan does, the `[auto]` decisions, the assumptions to check, the checker's verdict, the plan's ref (`PBI-<id>:plan` for a PBI; for a task, its latest plan and `.planning/` on the branch).
- Then, when you create the next step, the implementation hand-off to `implement` with `depends_on: ["new:1"]` under approval `ask` (none under `auto`): the implementation agent reads the review's answers; changes or corrections come back as a new planning task.

## Estimates
- Given with `record_estimate`, always `human_hours` and `stages`; optional for planning (skip it when the latest estimate of the PBI or task still holds).
- Human h: a developer who knows the stack, alone, without an agent, incl. tests and review fixes; kept for comparison.
- Stages: one entry for each stage still ahead (refinement, research, planning, implement, test, review, docs, demonstration); their sums are the agent and user totals.
- Agent h of a stage: an agent working it, incl. running tests; excluding waiting for review.
- User h of a stage: the user's own time in it: answering its questions, reviewing its plan or code, fixing.
- Complexity: 1 trivial, 2 small and local, 3 several files or one contract, 4 several components or a migration, 5 cross-system or unclear.
- Confidence: high = every task verified in code; medium = some tasks inferred; low = key parts assumed.
- Basis: the 2–3 things that drive the numbers.
