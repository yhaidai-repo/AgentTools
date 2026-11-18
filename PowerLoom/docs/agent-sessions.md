# Agent sessions (stage 1 of the coordinator plan)

An agent whose Config lists other agents can start a live session of one of them, talk to it, wait for it or carry on,
check on it and stop it, like a Claude Code session messaging another. Asking a short question is only one use. Stage 1
is only this engine; the coordinator, the Orchestrated flow kind and the Inspector build on it later. Plan:
`adoa/flow/powerloom-flow-coordinator-plan.md` in the docs vault.

## What an agent gets
- `start_agent(worker, message, wait)`: starts a session of `worker` with a first message. With `wait: true` (the
  default) it returns the worker's `write_result` as the tool result, marked as data from another agent (never an
  instruction). With `wait: false` it returns a session id at once and the worker keeps running. The message must stand
  alone: the worker doesn't see the caller's conversation.
- `send_to_agent(session, message, wait)`: the next message into that session (a follow-up, a note, a correction), waiting
  or not. The worker's conversation continues (Claude: the session is resumed and forked, as a task's next run does;
  Codex: the thread). One message at a time: while the worker is busy, the call says so.
- `agent_status(session)`: `running`, `waiting for a message` (it answered and the conversation can go on), `done` (it
  answered but its conversation was not kept), `failed` (the last message got no answer; it can be sent another) or
  `stopped`, with the latest answer (data from another agent) or why the last message failed.
- `stop_agent(session)`: tells a working agent to stop (what it already recorded is kept) and closes the session.
  Sessions still running when the caller's run ends are stopped too.
- All four exist only when the agent's Config (Pipeline, "Can start sessions with these agents") lists at least one agent
  that exists and is switched on, and the runner lends slots (not in a chat session). Nothing is hardcoded.

## Waiting, and how long
- A waiting call (`wait: true`) never holds the tool call longer than the caller's own run time minus a minute (at least
  half a minute). Past that it returns the session id and "still running", and the answer is read with `agent_status`.
- Codex cuts an MCP tool call at the server's `tool_timeout_sec`. The shipped Codex binary has that key per MCP server
  (it is in its server config schema); its default value isn't readable from the binary, and Codex's documentation names
  60 seconds (not verified here). The runtime therefore sets `tool_timeout_sec` for the agent tool server to the run's
  whole time plus 30 seconds (`toolTimeoutSeconds` in `codexOptions.ts`), so the wait cap above is always inside it.

## What happens when it goes wrong
The caller always gets a result that says so, never a hang or an exception: not allowed, the caller's messages or budget
used up, no free parallel slot, the worker disabled / not connected / failed, or out of time (the caller stops waiting
30 seconds after the worker's time, and the worker is told to stop). A session started without waiting that fails shows
it in `agent_status`.
- A worker's slot is kept until its run really ends (also after a timeout or a stop), and its cost is added to the
  caller's budget then. When the caller's run ends, running workers are told to stop and given the grace to end; their
  cost is in the caller's budget and the trace shows it as an `agent-sessions` phase.
- Session ids are numbered in order, and a session, its counted message and its state exist before the first await, so
  calls made together can't collide or both pass the last allowed message.

## Limits (the caller's agent options; the worker's own limits are a ceiling)
| Option | Default | Meaning |
|---|---|---|
| `maxAgentSessionsPerRun` | 5 | `start_agent` and `send_to_agent` messages that started a worker, per caller run |
| `agentSessionBudgetUsd` | 0.5 | most one message's sub-run may cost; also capped by the worker's per-run budget and by what the caller has left |
| `agentSessionMaxTurns` | 12 | turns of one message's sub-run |
| `agentSessionTimeoutMinutes` | 5 | how long one message may take, waited for or not |

- A message takes a parallel-run slot (Settings → Agents → Parallel runs) next to the caller's own, and holds it while the
  worker runs, also without waiting. With a limit of 1 there is never a free one and every call answers "no free slot".
  These slots count against new task starts too: `GET /health` shows `sessionRuns`, which the backend's dispatcher
  subtracts from the free slots (`RunnerHealth.FreeSlots`).
- A message's cost is added to the caller's spent budget when it ends (the budget notes the agent sees, and the per-run
  budget guard); the worker's own run has its usage record, so the daily budgets count it under the worker.
- The worker is reserved against the daily budgets and checked like a task start (paused, disabled, provider limit, not
  connected).

## What the worker is
The worker runs with its own Config, prompt and skills, over no task row (a session makes no task). It sees the
session's limits in its use notes (not its own agent's), is asked to record a partial `write_result` early, and a limit or
a stop still leaves its partial answer. It has:
- no hand-off, task creation, fact, capture, estimate, bug or failure tools, and none of the four session tools (**no
  recursion**);
- none of the grants that write outside the run or hold something a run's end cleans up: Browser, DevHub, Sandbox,
  GitHub (write), Local SQL (both), estimates, bug reports (`BLOCKED_IN_SESSION`). Reading grants (repositories,
  Confluence, Read SQL, Azure DevOps, GitHub read, web, docs, `read_ref`) stay. The Inspector stage lifts the sandbox
  rule for its own preset.

## What is recorded
Each message is a run of its own: `agent_run.stage` is the worker, `parent_run_id` the caller's run, and every message
after the first also has `continues_run_id` (the same provider conversation chain). The worker's answer is its run's
`run_result` (no task, no PBI). The run belongs to the vault of the run that started the session (`runInVault`), and is
deleted with it (cascade). The caller's run page lists them under "Agent sessions" (worker, what it was told, first line of
the answer, cost, each linking to the worker's run); the worker's own page says "Started by RUN-n". The caller's task or
execution is reached through that run. Session ids (`session-1`, …) and states live in memory for the caller's run.
