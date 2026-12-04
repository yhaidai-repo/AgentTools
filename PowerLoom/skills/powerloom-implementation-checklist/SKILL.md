---
name: powerloom-implementation-checklist
description: "How the PowerLoom implementation agent builds the approved plan of a PBI or a task with GSD: the review outcome first, the build recipe of the plan's mode (trivial, medium, large), execute-phase per phase, builds and tests in the sandbox, checkpoints, answering verify-work, the hand-over (to review or to a person, as the run's approval says; branch, open UAT items) and never pushing. Use when starting an implementation task, before the first GSD command."
metadata:
  audience: agent
  category: engineering
---

# Implementation checklist

## Build by the plan's mode
The mode in `<implementation>` is planning's choice: follow it, never re-decide it. Trivial and medium plans are `<quick_id>-PLAN.md` in the plan's `.planning/quick/` folder. Codex reaches a GSD workflow by its file (`.codex/gsd-core/workflows/<name>.md`), starts each `Agent(subagent_type=…)` as the "GSD roles on Codex" section says, and no guard counts its `spawn_agent` calls: keep the mode's sub-agents yourself.

### trivial — edit directly (about 60 turns / 5 USD)
1. Make the plan's tasks yourself (Skill `gsd-fast` allowed, not required; its redirect to `gsd-quick` doesn't apply). No sub-agents.
2. Commit as `fix(<id>): <what changed>` (also with `gsd-fast`, instead of its `fix: …`).
3. Build and test in the sandbox, then `write_implementation`. A change the plan doesn't cover goes back to planning.

### medium — one executor, one verifier (about 150 turns / 15 USD)
1. One `Agent(subagent_type="gsd-executor")`, sequential, with quick.md's Step 6 prompt (`<sequential_execution>`, no worktree isolation): the plan and `.planning/PBI.md` in `<required_reading>` instead of STATE.md, the output of `node .claude/gsd-core/bin/gsd-tools.cjs query agent-skills gsd-executor`, SUMMARY at `<task_dir>/<quick_id>-SUMMARY.md`. A SUMMARY with `status: complete` already there (a re-run): don't start it again.
2. Build and test in the sandbox; red → fix, commit, again.
3. `gsd-verifier` as in `workflows/quick/steps/quick-verification.md`, writing `<quick_id>-VERIFICATION.md`; its status from `gsd-tools query verification.status "<task_dir>" --pick status`.
4. `gaps_found`: one fix round (the executor again with the gaps, build and test, the verifier again); what stays open is the hand-over's. `human_needed`: those items are UAT steps for the person.
5. Skip quick.md's STATE.md and docs-commit steps.

### large — today's path
`gsd-execute-phase` per phase and `gsd-verify-work`, as the sections below say, with today's limits.

Near the turn or USD hint: stop starting new work, build and test what is done and hand over with state gaps.

## Before GSD runs
- Read `<implementation>`: only `outcome="approved"` builds. Replan: hand the changes to `planning` as written, nothing else. Blocked: write the reason and stop.
- Read the plan (`PBI-<id>:plan` for a PBI; for a task, `.planning/` in the worktree is the plan `<implementation>` names) and `planning inspect`: which phases and plans are done (SUMMARY), which are next. Trivial and medium: the quick PLAN.md, and whether its SUMMARY exists.
- Note the build and test commands `<implementation>` names; with none configured, find the repo's own (solution, package scripts) and say so in the verdict.
- When you have `sandbox_open` and `sandbox_restore`, call them once before the first edit, executor or execute-phase, so packages are restored before the executors build. Without them, say so in your result as a limitation.
- Builds and tests are plain Bash, from you and from GSD's executors: the shell runs them in the sandbox on a fresh sync of the worktree. Keep each a single command (or `cd <folder> && <command>`); a compound with other commands isn't routed.
- A new NuGet package, when you have `sandbox_restore`: it with `packages` first (the sandbox has no network otherwise), then the PackageReference in the worktree.
- PowerLoom records each sandbox build and test: `write_implementation` refuses until the build command passed and the test command ran in this run. A restore or build failure the code can't fix ends the run blocked with the exact error, never a hand-over of unbuilt code; an earlier conversation's "feed unreachable" is retried, not assumed.

## Executing
- Large: one phase at a time, in roadmap order; GSD runs its waves in order. Don't restart a phase that is still working.
- One commit per task is GSD's, and your own fixes are separate commits: they are checkpoints inside the run. When the run ends, PowerLoom folds the branch's commits into one commit `#<id> <commit_summary>` for the person; don't squash, amend, reset or rebase them yourself.
- Red after a phase: fix in the worktree, commit, build and test again. A failure the plan can't fix (wrong contract, missing data) goes back to planning, not into a new plan.
- `## CHECKPOINT REACHED`: decide it from the plan, the code and the PBI or task with evidence; record each with how you settled it. A business decision you can't prove stays open for the person.

## Code rules
- Call `codeRules_read` before the first edit, executor or execute-phase. GSD's planner, executor, fixer, reviewer and verifier sub-agents get the rules for the plan's files from `.claude/powerloom-skills/powerloom-code-rules/SKILL.md`, which PowerLoom writes for each run and never commits.
- Every rule break found (your check, a phase's code review, verification) is fixed before the hand-over, also one GSD's review lists as a warning or would leave for later. Run the review or verification again after the fix: `write_implementation` refuses while a report still names a rule.
- One that truly can't be fixed: a blocking question to a person (rule id, file and line, why, options), then `write_result`, status blocked. Never hand over with it only listed as deferred or as a deviation.

## Verifying
- verify-work stops on text; answer it in the same conversation. Gates: the recommended option when the PBI or task supports it. Human tests: `skip: needs a person: <why>`. Never `pass` without seeing it pass.
- One gaps round at most (`--gaps-only`), then verify again. What stays open is the hand-over's.
- The verdict line: per phase the verifier's status and score (medium: the quick task's; trivial: none), plus the last build and test result.
- SQL checks (database scripts, migrations, SQL integration tests) don't run in the sandbox: it has no SQL Server. With Local SQL granted, run them against a Local SQL server (`sql_local_provision` or `sql_local_claim`, then `sql_execute` with `dryRun`, `sql_query`). Without it, list them as a manual check for the person. Never mark a SQL check passed without running it.

## Hand-over
- `write_implementation` first: summary for the reviewer (what changed and why), the pull request title in the repo's style, the hand-over commit's one-line summary (`commit_summary`, without the id), the verdict, the checkpoints.
- Follow the `Hand-over` line of `<implementation>`; the run's approval decides it.
- To a person: `hand_off` to a person, task, intent review, gate none. Steps: review the branch's one commit in the worktree; one step per open UAT item (what to test, where, what to report back); push the branch and open the pull request with the description in the task.
- To a next step (approval auto, or a flow's required call): `hand_off` to it with intent continue; the package says what was built, the branch and the open UAT items.
- Outside a flow on approval auto: the review first, then the person's task with the review in `depends_on`.
- The package names the hand-over state: ready (verified, nothing open), needs-person (tests only a person can run) or gaps (plans not done, verification failed), and why.
- Never push, never open the pull request, never run the ship step.

## Bugs of a PBI (child items, PBI work only)
- Built on the parent's branch (or the item's own, when it has one), inside the parent's plan: only the fix's plans, with the bug's reproduction as a test.
