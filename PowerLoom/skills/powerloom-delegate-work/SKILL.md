---
name: powerloom-delegate-work
description: "Coordinate multi-part work across models: an advanced model plans every piece, cheaper models implement them in separate sessions or sub-agents, and the coordinator reviews each result. Use before starting any session or sub-agent that builds or fixes code, whether you chose to start it or the user asked, and when the user asks to delegate or split work by complexity, or to plan on an expensive model and build on cheaper ones. For Claude Code, Codex and PowerLoom runs."
metadata:
  audience: powerloom
  category: planning
---

# Delegating work by complexity

You are the coordinator. An advanced model plans once, so implementers don't each re-read the same code or decide the same
things differently; cheaper models then carry the plan out. Your tokens go to decisions and review, not to typing code.

A PBI going through PowerLoom's planning and implementation agents already has this split through GSD: don't add this on top.

## When to delegate
- **Delegate:** two or more pieces of real work, or one long piece that can be fully specified up front.
- **Do it yourself:** a few tool calls, one small edit, or anything where the brief would cost as much as the work.
- **Keep on the advanced model:** design, an unclear root cause, and anything whose decisions can't be settled before it starts.

Coordinate from the advanced model: a host can ignore a request for a model above the session's own. On a cheaper model, tell
the user before planning.

## 1. Plan
1. Check the base first: read the code on the branch the implementers will start from, not an older one or the remote's copy.
2. Read the code each piece touches. A plan written from memory passes its mistakes to every implementer.
3. Ask the user about every decision you can't settle from the code or the docs. Never leave one for an implementer.
4. Write the plan to a file that outlives this chat (the project's vault note, when it has a vault), starting with the
   implementer rules below. For each piece:

| Field | Content |
|---|---|
| Goal | What it does and how to tell it is done |
| Steps | Concrete steps with files and symbols, every decision already made |
| Model | The tier from the table below |
| Waits for | The pieces that must land first |
| Touches | The files it writes |
| Base | The branch or commit it starts from |
| Checks | The commands that prove it works |
| Stops | Any point that needs the user's OK, such as before starting a container or changing data |

## 2. Pick the model
Choose the lowest tier that can finish the piece without making a decision of its own.

| Tier | Work | Claude | Codex |
|---|---|---|---|
| Advanced | Planning, design, review, unclear causes, data, migrations, security | `claude-opus-5-5` | `gpt-6-astra` |
| Bounded | Code that follows a plan, with its tests | `claude-sonnet-5-5` | `gpt-6.1-sol` |
| Mechanical | Renames, moves, config, repeated edits, searching and summarising | `claude-haiku-5-5` | `gpt-6-luna` |

These ids age: when the host lists its models, that list wins. A PowerLoom run takes only models of its catalog (Claude Opus, Sonnet and Haiku 5.5; Codex `gpt-6.1-sol` and `gpt-6-astra`): it has no `gpt-6-luna`, so give the Bounded and Mechanical pieces on Codex `gpt-6.1-sol` there.

## 3. Get the OK
Show the user the pieces, their models and their order, then wait, unless they already told you to go ahead. Re-check the base
just before starting: anything that moved since you planned goes into the brief as a correction.

## 4. Start the pieces
Use the first row whose tools you have.

| Host | Start with | Model | Own checkout | Result and follow-up |
|---|---|---|---|---|
| Claude desktop app | `start_session`: `context: "fresh"`, `prompt`, `background` | `model`, `effort` | `use_worktree: true`, `source_branch` | The app wakes you when it ends; `SendMessage` to its session |
| Claude Code | `Agent` | `model` (`sonnet`, `haiku`) | `isolation: "worktree"` | Its final message; `SendMessage` to continue it |
| Codex | `spawn_agent`: `task_name`, `message`, `fork_turns: "none"` | `model`, `reasoning_effort` | None built in: run `git worktree add` yourself and name the path in `message` | `wait_agent`; `followup_task` or `send_message` |
| PowerLoom run | `hand_off` or `task_create`, to an agent you may assign | `model` and `model_effort` on the call, from the tier table's Claude or Codex ids; leave them out to inherit (inside a flow, the flow's target task's model; elsewhere your task's); an explicit model stays with that child | Its own run | The task's result |

The brief stays short. It points to the plan's section and rules, and adds the base, what "done" means and any corrections to the
plan; the plan is not retold.

- Start only what can run now; the rest waits for what it depends on.
- Two writers never touch the same files. That includes generated files (OpenAPI, clients, lock files, migration snapshots):
  one piece owns them, or they are regenerated after the merge.
- Heavy test suites and shared stacks run one at a time, behind a lock named in the plan.

## Rules for every implementer
Put these at the top of the plan.

- Follow the plan. If the code contradicts it, stop and report; don't work around it.
- Write only the files your piece lists, in your own checkout.
- Don't delegate further unless the plan says so.
- No commit until the user has reviewed the work, and no push.
- End with a report: what is done, every departure from the plan, the checks you ran with their results, what you didn't verify.

## 5. Review
A report is a claim, not proof. On the advanced model, for each piece:
- Read the diff, riskiest code first, and compare it with the plan and its Checks.
- Run the checks that matter, or say they are the implementer's word.
- Send fixes to the same session or agent, which already has the context, not to a new one. After a second failed attempt, move
  the piece up a tier or do it yourself.
- Record what was built differently in the plan, so later pieces start from the truth.

## 6. Land and report
- Commit and merge only with the user's OK, one wave of pieces at a time.
- Run the full suites once on the merged code, alone, before the next wave starts from it.
- Stop after each wave and tell the user: the branch and checkout of each piece, what you verified, what rests on a report, and
  what comes next.
