# PowerLoom Flow: handoff (2026-11-06)

State of the PowerLoom split work and what is left. Written for whoever continues on another machine, person or agent.
Design and plan live in the docs vault (`personal-projects`, folder `adoa/flow/`): `powerloom-flow-design.md`,
`powerloom-flow-plan.md`; parent idea `adoa/architecture/powerloom-services-split.md`. The summary below is enough to
continue without them.

The branch, phase and "what to do next" tables are the state of 2026-11-06 and are not kept current; "How it works (as built)" is.

## Goal
Split PowerLoom into three apps, each its own compose service with its own header and links to the others, all writing
through the one write API (actions → `PowerLoomPort` → .NET endpoints):
- **Flow** (new, first): N8N-like canvas. A flow is a reusable workflow of agent nodes with **required** and
  **optional** edges, run for a PBI or a task. An execution is the group of ordinary tasks it creates, one per node.
- **Configuration**: today's Settings and vault configuration.
- **Management**: the rest of today's pages (Agents, PBIs, Tasks, Runs, Reviews, Vault, Dashboard). Today's behaviour
  (tasks, chaining v2, re-run, schedules) must keep working there without any flow.

## Branches (both pushed, neither merged into `main`)
| Branch | Base | Holds |
|---|---|---|
| `powerloom-flow-prototype` | `main` `cef60f51` | phases 0–3 below |
| `powerloom-parallel-runs` | `main` `cef60f51` | phase 5 below, independent of Flow |

Nothing is deployed. The compose image was never rebuilt from these branches and **the migration
`20261103205608_Flows` has never run against a real database** (only the tests' throwaway Postgres).

## Phases
| # | Phase | State | Commit(s) |
|---|---|---|---|
| 0 | UI prototype `apps/flow` (canvas, mocked run) | done, checked in the browser | `a1570dce` |
| 1 | Flow aggregate: tables `flow`, `flow_execution`, endpoints, commands `flow.*` | done, suites green | `7804a079` |
| 2 | Engine: creates and advances the tasks, hand-off rows, hooks, steps view | done, suites green, **no live run** | `9b2cf022`, `ada82422` |
| 3 | Flow app on the real API (reads, server actions, run dialog, executions, web flow tag) | **code complete, builds and unit tests green, never run against a migrated database, no browser check** | `04e7185c` and the commit that adds this file |
| 4 | Project entity (holds PBIs and tasks; Flow picks targets per project) | not started | – |
| 5 | Parallel agent runs (`RUNNER_MAX_PARALLEL_RUNS`) | done on its own branch, suites green, **no live run** | `5698a9e9` |
| 6 | Triggers (ADO events, schedule, manual, custom) | a flow has a Schedule trigger (user, 2026-11-29, reversing 2026-11-08: its cron and time zone are the flow's own setting, no separate schedules panel; task schedules stay for tasks); ADO events and custom deferred by the user, design open | – |
| 7 | Configuration and Management apps | not started | – |

## What to do next, in order
1. **Verify phase 3 live.** Bring a stack up from `powerloom-flow-prototype` on a scratch database (never the real
   one first): the backend applies the Flows migration at start. Then in the Flow app (`http://127.0.0.1:3120`): create
   a flow (agent A → agent B required; B → C optional), Save (version shows), reload, Run for a PBI, watch
   `/executions/<id>` poll, check the tasks in the web app carry the `flow FX-nnn` tag, cancel one execution, delete a
   flow. Take the `phase3-*` screenshots into `apps/flow/docs/`.
2. **First real execution** with an enabled agent pair, e.g. `better-refinement` → `design`: confirm the downstream
   task receives `<handoff>` with the upstream result (`refs.results: RUN-n`), and that the dispatcher starts it
   without waiting for cron.
3. Decide the open points below, then phase 4, then phase 7. Phase 6 waits for the trigger design.
4. Merge order when ready: `powerloom-parallel-runs` and `powerloom-flow-prototype` both branch from the same `main`
   commit and touch `docker-compose.yml`, `openapi/PowerLoom.Api.json`, `packages/client/src/schema.d.ts` and
   `package-lock.json`: expect conflicts there; regenerate the OpenAPI json and the client after merging instead of
   resolving by hand.

## How it works (as built)
- **Definition** (`packages/core/src/models/FlowDefinition.ts`, zod; mirrored by `FlowDefinitionRules.cs`):
  `nodes: [{id, type: "agent", agent, kind, title, runs?, position}]` (a flow has no trigger node since item Q),
  `edges: [{id, from, to, kind: "required" | "optional"}]`. At least one agent node, unique ids, no cycle through required edges,
  each node's `kind` must be in its agent's `handles`.
- **Orchestrated flows** (`kind: "orchestrated"`): the edges are permissions, not a sequence the engine runs. The entry (the Coordinator) may
  call every node connected to it, directly or through worker edges; a worker's hand-off to the next node is held as a question the
  Coordinator approves (Auto) or a person does (Ask), and approving it starts that node's task with the hand-off's package. See
  [agent sessions](agent-sessions.md#worker-hand-offs-user-decision-2026-11-30).
- **API**: `PUT /api/flows`, `DELETE /api/flows/{id}` (409 while an execution runs), `POST /api/flows/{id}/run`
  (`{vault, target: {kind: "pbi", pbiId} | {kind: "task", itemId}}`), `POST /api/flow-executions/{id}/cancel`,
  `POST /api/flow-executions/{id}/rerun` (`{vault, nodeIds?, startOver?}`) and `.../start-over` (`{vault, cancelRunning?}`, answers the new
  execution). Actions: `flow.save|delete|run|cancel|rerun|startOver|list|get|executions|execution`. Ids `FL-nnn`, `FX-nnn` (global).
- **Engine** (`src/PowerLoom.Core/Features/Flows/Engine/`, `FlowAdvancer`): run creates the tasks of nodes without
  incoming edges, and nothing else. A node's calls (its outgoing required and optional edges) are the run parameter of its
  tasks: `data.runConfig.createTasks` lists them (and the kinds it may hand back to) and replaces the agent's `canAssign`
  (a task without a run config still uses `canAssign`); `mustHandOff` lists the required ones, which the agent must hand
  off to itself (`hand_off`, `intent continue`). A hand-off (or `task_create`) to a kind the creating node calls creates
  that node's task (key `<FX>:<node>`, pinned `agent:<id>`, run config of the node, waiting for the sender and for the
  node's other required predecessors), or, when the node already has an open task, joins it with another `handoff` row
  and dependency, so a node waits for all its predecessors (`packages/agents` `commitCreatedTasks`, `flowCalls`). A run
  that ends without a required hand-off is blocked with a human task naming the missing call (`settleTask`), never done.
  The engine dispatches the agents of the execution's open tasks on every advance. Tasks carry
  `flow_execution_id` and `data.{flowNodeId, flowId, flowVersion, key, createdBy: "flow"}` (a hand-off's node task: no
  `createdBy`), bypass `OnePerPbi` and the per-PBI cap; other tasks an agent creates inside an execution inherit the
  markers.
  Advance runs on the runner callback (`AgentRunSaga`), on a person's close (`CloseItemEndpoint`) and every minute
  (`FlowCronSource`), idempotent under an advisory lock. Status: `failed` on a cancelled node task, Blocked keeps the
  execution running, `done` when every node task and inherited item is closed, cancel cancels the open flow tasks and stops every run still working for the execution (`FlowRunStops` through `TaskStops`, the path of task_stop; it waits up to `Runner:StopSettleTimeout` for the runs to settle their tasks, which then end cancelled, and names a run that kept going in the answer's warnings).
  Names (user decision 2026-11-30): **Continue** keeps what is done and picks up what stopped (the API and tools keep their older names: `/rerun`, `flow_rerun`, `task_rerun`); **Re-run** starts fresh (`/start-over`, `flow_startOver`, `startOver`).
  A step without a task reads `pending` while the execution runs; one that only optional calls lead to reads `optional-not-called` once every
  caller is done without having called it (`FlowSteps`, mirrored by packages/core `flowStepsOf`; the status is a plain string, older clients show it as open).
  Continue of a node task reopens that task only. **Continue of an execution** (`FlowExecutions.RerunAsync`): a `failed` or `cancelled`
  one reopens its cancelled, dismissed, failed and blocked node tasks through `TaskRerun` (done steps stay done; a deleted task
  refuses it), a `done` one reopens the `nodeIds` named (none refused), and a `running` one reopens its blocked node tasks only
  (`FlowContinueSteps`: refused while a run is in progress or when none is blocked; a blocked step that waits for a person's open
  question or task is left to that item); one conditional update of the status inside the transaction
  lets one of two concurrent continues win, and the change is a `status_history` row of kind `flow-execution`. The advancer then
  carries on as for any running execution. **Re-run** (`StartOverAsync`) is a new execution on the same target and the flow as
  it is now, and ends the old one in the same transaction (waiting tasks cancelled, a running step stopped, its bugs moved to the new
  execution; `flow_execution.started_over_from` records it, `trigger_event_id` is not inherited); a task target is copied the way the
  engine makes a node's task (`data.startedOverFrom` names the old execution), a running execution needs `cancelRunning`. A cancelled
  execution places no hand-offs (`commitCreatedTasks`). Both start paid agent runs: the actions say to ask first.
- **Loops** (2026-11-11; `FlowLoops.cs` / `packages/core/src/flowLoops.ts`): calls that form a closed circle are a loop. A save finds
  every loop from the edges and writes `definition.loops: [{nodes, entry, closingEdge, max}]`; a caller only gives `max` (found by
  the closing edge's id; 3 when left out, 1 to 20), and a save that sends no `loops` keeps each loop's stored `max`. A definition
  holds only the loops its `loops` name, so one saved before loops (and an execution running at deploy) has none. Rules (the same
  message in `FlowDefinitionRules` and `flowDefinitionProblems`): the circle has one way in (its `entry`: a start node, or the node a
  call from outside leads into), the call back into the entry (`closingEdge`, from the `decider`) is optional, every call from a loop
  node to a node outside it is optional, and overlapping or nested cycles are refused (every node of a loop has one call in and one
  out inside it). A **round** is one pass through the loop; `max` is the passes in total (max 3: the loop runs at most 3 times, so 2 hand-backs; the third is refused). Round 1 keeps
  today's key `<FX>:<node>`; round n of a loop node is the task `<FX>:<node>:r<n>`, with `data.flowRound = n` (a task a loop
  node's agent creates inherits it, a human task or question too). The call that closes the loop makes round n+1 (`callRound`); past
  `max` the `hand_off` / `task_create` tools answer with that error (`loopRefusalOf`, also for a helper task the decider created, and for
  a hand-back and a hand-on out of the loop in one run: the second is refused) and `placementOf` throws it again at commit,
  writing nothing. A re-run of a done execution may name a loop's deciding step only (the loop resumes there). The task that stands for a node is its latest round's (`FlowExecutionTasks.ByNode`), so
  Settle, steps and re-run work on the current round. In the last round the decider's run config loses the entry's kind and says
  `loop: {round, max, decider}`, which the first message states (`runConfigBlock`). The rounds are not counted anywhere: the
  execution read (`FlowExecutionView.Loops`, `FlowExecution.loops`, `flow_execution`) takes them from the keyed node tasks:
  `round` (0 before the first), `max`, and `stopReason` once every task of the loop is Done (`limit-reached` when that was the
  last round, `exited` before it).
- **Flow app** (`apps/flow`, see its README): reads through drizzle (`@powerloom/core`), writes through the actions;
  vault from the web's cookie `powerloom_vault` (shared on `127.0.0.1`); pages `/`, `/flows/new`, `/flows/<id>`,
  `/executions`, `/executions/<id>`; shows a notice instead of failing when the flow tables are missing.
- **Parallel runs** (other branch): runner slots by task id, `/health` lists `runningTasks` and `maxParallelRuns`,
  dispatch claims at most the free slots, startup sweeps skip live runs, in-process DevHub lease, budget reservation.
  Default 1 = today's behaviour.

## Decisions (the user's)
Three separate apps, Flow first; each app its own header with external links; single user, no roles; a node is an
agent (more node kinds later); "3 runs" on a node = today's re-run, no fan-out; blockers go to the user as human
tasks, as today; output passes through the hand-off feature; a saved flow change applies to executions started after
the save; drag-and-drop canvas; reuse today's Run and Tasks pages by link; a Project entity holds PBIs and tasks;
agents should work on several tasks in parallel; triggers later.

## Assumptions made while building (confirm or change)
- Blocked node task keeps the execution running; only cancelled, dismissed or deleted fail it.
- `done` also waits for items an agent created inside the execution (human tasks, questions).
- Cancel leaves an in-progress task to finish its run and does not close human items.
- Ids are global, not per vault; a flow cannot change vault; a duplicate name in a vault is refused.
- The Flow header shows the vault read-only; switching stays in the web app.
- Parallel runs: the cap is read from the runner's `/health`; the DevHub lease waits 5 minutes then refuses; the
  budget reservation is the agent's `perRunUsd`, kept in the runner process.

## Open points
- "Project" clashes with the docs-vault project folder (`data.project`): pick the name.
- Does a node choose the task kind (built this way) or should the agent imply it?
- Required edge on Done only (built) or also on other closes?
- `otherAgentTasks` in an agent's `waitFor` serialises parallel branches of a flow on one PBI.
- Reads bypass the API (as web does); a GET surface would be the clean fix.
- Trigger kinds and where they live next to today's schedules.

## Checks (green on 2026-11-06 unless dated otherwise)
```
npm ci                                   # repo root
npm run typecheck                        # all workspaces
npm run test -w @powerloom/flow          # 6
npm run test -w @powerloom/core          # 142
npm run test -w @powerloom/agents        # 582 pass, 6 skipped (2026-11-04)
npm run build -w @powerloom/flow
npm run build -w @powerloom/web
dotnet test PowerLoom/tests/PowerLoom.Api.Tests   # 454 (2026-11-04; needs Docker for Testcontainers; ~10 min; run alone)
```
The .NET suite gets load timeouts when another heavy job runs beside it.
