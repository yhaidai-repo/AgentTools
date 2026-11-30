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

A person can also cancel one worker from the execution page (Coordination): `POST /api/runs/{runId}/stop`, which asks the
runner (`POST /sessions/stop`) to stop that run alone. The worker keeps what it had, the session is `stopped` and its
caller is told the user cancelled it, and the caller's run carries on.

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

## In an orchestrated flow
For a run on a flow node of an `orchestrated` flow, the nodes connected to the entry replace the Config's list of agents: every
node on an edge path from the entry, directly or through worker edges (coordinator -> planning -> implementation: both are workers
it may call; user decision 2026-11-30), nearest first (`permissionsOf`, `FlowGraph.PermissionsFrom`: the same in TypeScript and
C#). The edges give the order the work is meant to go in, never a limit, and a node no path from the entry reaches never runs. A
worker run may message nobody (its edges are its hand-offs, below). A fixed flow keeps the Config's list.
- Every node it may call allows both ways of calling its worker: a live session (`start_agent`, `send_to_agent`) and a task
  (`task_create`, `hand_off`), each with the tools the entry's agent was granted. The entry chooses per call (the
  `powerloom-coordination` skill, "How to call a worker"). An Auto flow allows the calls at once; an Ask flow once a person
  approved the agent (below).
- An edge has no call settings and no count of its own (user decision 2026-11-29). What bounds the calls: the entry's run
  limits and budget (`maxAgentSessionsPerRun` for live messages; `maxDepth`, `maxTasksPerRun` and `maxTasksPerPbi` for
  tasks, the last one only for work on a PBI), the daily budgets and each worker's own budget. A `maxCalls` or `mode` stored
  on an edge by an earlier version still loads, is saved on and is not read.
- A flow task whose execution can't be read gets no session tools.

### Tasks for workers
- The entry's task (its run config, set by the flow) may create the task kinds of every node it reaches and no others, whatever its
  agent's "may hand on" list says; each task is pinned to the node's agent (of two workers that handle one kind, the nearer one,
  then the earlier edge). A worker's task may create only the kinds its own edges lead to (`handOffsOf`, `HandOffsFrom`), and each of
  those is held (next section), also a later one made after the node's first task closed.
- While the node's task is still open, a further call joins it instead of making another task (as in a fixed flow): a
  `hand_off` adds its package (a run of the task already going doesn't see it), a `task_create` adds nothing of its
  message. What either one `depends_on` is added to the task's waits. The tool result says so, naming the joined task
  (or `new:<n>` of the run's earlier call). Once the node's task is closed, each call makes a task of its own.

### The entry waits for its workers' tasks
- A run that called a worker with a task leaves the entry's task waiting for it (`data.dependsOn`, the ordinary wait),
  whatever the hand-off's intent or the result's status. The called task never waits for the entry's, and a call whose
  `depends_on` names the entry's own task is refused.
- The task runs again once every task it waits for is closed in any way: done, cancelled, dismissed or deleted. In an Ask
  flow a blocked worker's task holds it until a person continues or cancels that task; in an Auto flow the Coordinator is woken
  for it (below). A run its budget stopped leaves the entry's task blocked as usual; its Continue waits for the called tasks too.
- A run of the entry's task waits for every worker task its task made in the execution that is not settled yet, earlier
  runs' included, not only for its own calls: a Coordinator woken while workers still work keeps waiting for them.
- That run's first message (a continued conversation's note too) holds a `<worker-result>` per such task: its agent,
  status, what it was closed with and its latest run's result (cut at 12,000 characters), marked as data from another agent.
- It ends when a run calls nobody and asks nothing: that run settles as any task does. Each wake-up needs a called task to
  close, and each of its runs is held by the run limits and budgets above.

### Approval of calls (user decision 2026-11-26)
The flow's mode alone decides. An edge has no approval setting; an `approval` stored on an edge by an earlier version still
loads and is not read.
- **Auto flow:** every edge's calls are usable at once and no approval question exists.
- **Ask flow:** the first `start_agent`, `send_to_agent`, `task_create` or `hand_off` to a worker sends and creates
  nothing. The runner writes a question at once, naming the worker, with what would be sent as its Context and the buttons
  Approve and Reject. The call says to stop that piece of work, and the task waits on the question and runs again once it
  is closed.
- A later run of the task reads the answer. Approved: the worker can be called, in that execution. Rejected, dismissed or
  deleted: calls to that worker are refused, saying so, and nothing is asked again in that flow execution.
- One question per execution, node and worker, for live sessions and tasks alike: an approval covers every edge to that
  agent. An open one is reused, never doubled.
- Only code reads it, from `data.workerApproval` (execution, node, worker; no agent tool takes data keys) and the stored
  form answer `data.answer` (`by: "human"`, `decision: "Approve"`). A title, a look-alike form or an answer's text counts
  for nothing. It has no suggested default, so only a person answers it. Chats and agents can't answer or dismiss it
  (`personOnlyRefusal`, `PermissionApprovalGuard`), and a run's outputs can't write it answered (`AnsweredPermissionApprovals`).
- A run stopped early (turns, time, Stop) ends blocked as any other: the question stands, and a Continue reads its answer.

## Auto runs: what goes on without a person (user decision 2026-11-26)
An Auto run is a task whose run config says `approval: auto`: every task of an Auto flow, a task created as Auto, and the
tasks such a run creates.
- A question with a **suggested default** is answered with it when it is written: the recommended option (one of the
  question's options), or, for a question with a form, the answers its field defaults and the recommendation give, when
  every required field has one. The recommendation replaces the default of the one choice field that offers it. Wording
  and risk play no part.
- **A question only the user decides** waits for them, whatever it recommends (user decision 2026-11-29): `hand_off` with
  `user_decides: true` (blocking, to a person), stored as `data.userDecides`. Refinement, planning and implementation ask
  every behaviour the user sees that no source decides this way.
- A review that gates what follows (`hand_off` with `gate: approve`) is closed as done, approved.
- The answer is recorded as an assumption (`data.assumption`, `data.answer.by: "auto"`).
- Outside an Auto orchestrated flow, a question without a suggested default, and any other task for a person, waits. Inside
  one, its Coordinator resolves it (next section).
- Ask runs answer nothing: a person confirms and resolves them.

## Worker hand-offs (user decision 2026-11-30)
A worker's `hand_off` or `task_create` for a node its own edges lead to (planning handing on to implementation) does not start that node
by itself, in either mode. The run's commit writes a question in its place (`workerHandOffHold`; `data.workerHandOff`, packages/core
`WorkerHandOffMark`): two buttons, Approve and Reject, no recommendation or default, written open and unanswered (it counts as a
permission, `ItemData.PermissionKeys`, so no chat or agent answers it through `/api/items/{id}/close`). Its mark carries the task as the
hand-off would have written it (the item spec, with its hand-off package).
- **Approving** it writes that task (`HandOffStarts.CloseAndStartAsync`, used by `CloseItemEndpoint` and `CoordinatorResolution`): the close and the
  start are one transaction, so an approval that starts nothing (an unreadable package, an execution that ended, an edge the flow no
  longer has, a mark whose execution or run isn't the question's own) is refused whole with a Conflict and the question stays open. The
  task goes through the same item writer as any run's tasks, placed in the node's step, with its hand-off row credited to the worker's
  run, as a task of the flow's entry (parent = the entry's task, which also waits for it, `data.dependsOn`), so the Coordinator reads its
  `<worker-result>`. The question records it (`data.startedTask`). Rejecting or dismissing it writes nothing; a question still open when
  its execution is cancelled, re-run or finished is dismissed (`HandOffStarts.DismissHeldAsync`).
- The tool refuses a hand-off that names what its own run creates (`depends_on` or package items `new:<n>`): the task is written after the
  run, when approved. `resolve_item` `answer` on a hand-off is refused ("approve or dismiss it").
- **Auto:** the question is an open item of the execution, so it wakes the Coordinator like any other (`CoordinatorItems`); it resolves
  it with `resolve_item`: `approve` (starts the task; at most 10 per execution, `CoordinatorCaps.MaxHandOffApprovalsPerExecution`,
  which stops flows that go round) or `dismiss` (rejects it). `answer` with the form's `decision` works too. It is never person-only.
- **Ask:** it waits for a person, who approves it on its item page. The execution stays open while it waits. The Coordinator's task is not
  woken by it: it waits for the task the approval starts.
- A fixed flow is unchanged: its hand-offs start the next node at once. The worker approval of an Ask flow (the first call to a worker) does
  not apply to a worker's hand-off: the hand-off question is its approval.

## The Coordinator of an Auto orchestrated flow (user decision 2026-11-26)
"Auto should be for sure Auto": nothing in an Auto orchestrated execution waits for a person while an agent can act. The
entry's run (the Coordinator) answers or resolves in the person's place, risky matters included (deleting data, production
changes, approving plans and stages). It gets no new tool permissions: a worker or the Coordinator still only does what its
grants allow. Ask flows are unchanged.

**Who.** Only the run of the entry task of a running orchestrated execution whose stored snapshot has `approval: auto` (the
flow's own mode, not a node's), while that task is in progress and the run is its latest (`CoordinatorScope`, from the
database, never from model text). A worker, an Ask flow, a fixed flow, a finished execution, an agent session or a chat gets
nothing. The entry's task is the one carrying the entry node's key (`data.key`); a task that only inherited the node doesn't.
The runner picks the same runs (`isAutoEntry`) before it calls PowerLoom.

**What it acts on.** The open items of its own execution (`CoordinatorItems`): each item for a person in the execution (a
question, a person's task, a repo confirmation, a required hand-off a run never made, a review), an access request of one of
its tasks, and each of its agent tasks that is blocked (a run that ended blocked, or was stopped). Findings, fact proposals and
questions marked `blocking: false` hold nothing and are left out.

**Wake-up.** A worker's question blocks the worker's task while the entry waits for that task, so the entry is woken on the
existing dispatch: when the execution holds an open item no Coordinator run has seen, the dispatcher lets the execution's own
items hold the entry neither as dependencies nor as items for a person (`CoordinatorWake`, `TaskValidation`); everything else
that holds a task still holds it. The dispatch comes from the usual places (a run's end advances the execution and dispatches
its agents; the flow ticker; the agent's schedule).

**Seen.** An item is seen while the run it was shown to (`data.coordinatorSeen`) still goes, and for good once that run
succeeded. A run that ended any other way (failed, timed out, stopped, budget, turns, usage limit, crashed) saw nothing: the
item wakes the entry again, within the caps below. A Continue of the entry's task forgets what its runs saw and were woken for,
so everything that waits is shown again.

**Its run.** It starts with `POST /api/runs/{runId}/coordinator/open-items`: all open items, each marked as shown to that run
and listed in the first message as `<execution-open-items>` (a continued conversation's note too) with its options, form fields
(by id) and text, marked as data from other agents (text that looks like the block's own tags is defused). A run that can't
claim them (refused, an error, PowerLoom unreachable) ends failed with the reason before its agent starts, and counts as a
failed attempt of the task. An item raised while the run works is not marked, and wakes it again after the run. It gets one
tool, with no Config switch, source "Coordinator of an Auto flow" (also on Only granted tools):
- `resolve_item(item, action, why, answer?, answers?)` → `POST /api/runs/{runId}/coordinator/resolve`. `answer`: answer a
  question or finish a person's task (`done`), with its form's `answers` ({fieldId: value}) or a text answer, through the
  checks a person's answer goes through (a form's, a repo question's repos); `dismiss`: dismiss a question, cancel a person's
  task, or cancel a worker's task that is open or blocked (for a worker's hand-off: reject it); `rerun`: continue a blocked worker task;
  `approve`: approve a worker's hand-off, which starts the next agent's task (the answer names it, `startedTask`).
- Each action is one decision in the entry task's log, marked an assumption, with `why` and the item
  (`coordination.decisions[].resolved`: item, action, raising task). These don't count against the log's 40 (their own caps
  bound them). The item's status history names `coordinator:<execution>` as the actor, a stored answer says
  `by: "coordinator"`, and an answer adds `data.assumption` (`by: "coordinator"`, the run). Then the execution advances, so a
  worker whose question was answered is dispatched at once.
- The item's row is locked for the action, as it is for a person's close: of two who close one item at once, the second is
  refused.

**What still waits for a person** (`CoordinatorPersonOnly`; `resolve_item` refuses it, the open-items list marks it
`person-only`): a choice only the user makes (`data.userDecides`), access or a credential a tool was refused for, a document to attach (`data.url`), a fact proposal (knowledge
acceptance, holds nothing), a worker approval (never asked on Auto), and the approval of a user action's call
([user actions in runs](actions/runs.md)). A person's task for a physical step (review and push,
git identity) has no marker: the prompt and skill tell the Coordinator to leave it. Such a wait never stalls the rest: the item
is seen once, the other workers go on, and the Coordinator's result names what is left.

**Completion.** An Auto orchestrated execution is done once its entry's task is Done and none of its agent tasks is open; items
still open for a person (follow-ups such as "review the branch and push") don't hold it, stay open for the person, and the
entry's result names them. The entry's task is not Done while a worker task it called is still open (it waits for it).

**Guards the Coordinator passes, only in its own Auto execution:**
- `personOnlyRefusal` / the item close endpoint's actor check: not touched; the Coordinator never uses `/api/items/{id}/close`
  or a chat action, only its own endpoint with its own scope check.
- The approval of a build of an unpushed branch (`UnpushedBuildApprovals`, `isBuildApproved`): the Coordinator may approve it
  for a task of its own execution. `isBuildApproved` counts a close by a person, or by `coordinator:<execution>` when the asking
  task belongs to that execution, so the approval never counts for another execution, vault task or chat.
- Not passed: the worker approval (`PermissionApprovalGuard`, `AnsweredPermissionApprovals`; an Auto flow never asks one),
  the approval of a user action's call (the same guards), fact proposals (left to the user), and a run's outputs still
  can't write an approval answered.

**Caps** (`CoordinatorCaps`, counted from the entry task's resolved decisions, which belong to the execution): 20 answers and
dismissals per execution (approvals and continues have their own: 10 hand-off approvals); 5 answers to items one task raised (a worker that still asks after that is asking the same thing: its
task is blocked "Continue or cancel it" and asks no more); 3 continues per task. A cap that is reached refuses with the reason, the
item is marked as shown to that run, and it waits for a person.

**Caps on the wake-up.** PowerLoom counts them itself when the dispatcher claims the entry with the wake-up, so they hold
whatever the runner does (`data.coordinatorWakes` on each item, `data.coordinatorEntryWakes` on the entry's task):
- 3 runs per open item: the first and two retries. A claim no run followed (paused, provider limit, budget, runner busy or
  gone) counts for nothing, and neither does a run the provider's usage limit stopped.
- 30 runs per execution, whatever came of them (usage-limit stops included), so runs that raise something new each time end.

Past a cap the entry is not woken: it stays held, its reasons naming the items and saying to answer or close them, or to
Continue the entry, which gives the wake-ups back. The entry's own failure limit (`maxFailures`) still blocks it first when its
runs keep failing.

## The execution of an orchestrated flow
- Its one step is the entry. A worker without a task is `skipped` from the start (the diagram: "may be called", then "no
  task"); the diagram draws what the entry may call, dashed, each from the node its edge leaves.
- It is done once the entry's task is Done and nothing inside the execution is open (an Auto one: no agent task of it is open;
  items for a person stay open, see above). Only the entry's task cancelled,
  dismissed or deleted cancels it: a worker's task a person cancelled doesn't.
- Coordination on the execution page lists each live session by its latest message, each task of a worker node and each
  open approval question, with its status. A running session has Cancel, as above. So has a worker's task that is open,
  blocked or running: it is closed as cancelled (`POST /api/items/{id}/close`), a run in progress being stopped first
  (`POST /api/tasks/{id}/stop`) and the close sent only once that run has ended the task, within 45 seconds; past that the
  page says to press Cancel again. The execution goes on, and the entry's task, which waits for it, runs again. A run that
  finished before the stop reached it stays done. Only the execution's own workers (`cancelFlowWorker`, the Flow app's
  function, no chat tool).

## What the Coordinator is told: `<execution-flow>` (user decision 2026-11-30)
Every run of an orchestrated flow's entry task, in either mode, gets the whole flow in its first message (and a continued conversation's
note), read when the run begins, so each run has a fresh one (`loadExecutionFlow`, `executionFlowBlock`): the flow's name and approval
mode; every node connected to the entry in order, with its id, agent, task kind, the agent's description, where its edges lead and, for a
worker, its step (done, running, blocked, waiting, cancelled or not started, with its task, latest run and that run's cost, and the first
line of its last result); the open comments of the reviews of the PBI or work branch by severity; the budget left (the reading of
`execution_budget`). One set of queries (`readFlowExecution`, `readFlowExecutionRuns`, the agents, one review query, one read of the usage
records), none per node: the latest run of each step's task with only the first line of its result, never the runs' bodies. It is marked as data, and
the text of other agents in it can't close the block or open another (every `<` of it is escaped, `escapeBlockText`, as in the other blocks of
the first message). If the flow can't be read the run still starts, with a block that says so in one line. Its prompt step is shown only
when the block is there.

## Coordinator reviews (user decision 2026-11-30)
A grant of its own in agent Config, "Coordinator reviews" (`coordinatorReviews`), on for the shipped `coordinator`. Three tools, only in
the run of a flow's entry task and only for reviews whose pull request links the execution's PBI or is on its work branch
(`reviewScope`; any other review or comment is refused with the reason):
- `review_read(prId?)`: the reviews of the execution with their open comments by severity, or one review as `review_get` reads it (the
  same action, with the usage records): comments with severity, file, line, status and the answer, the linked work items, the tasks.
- `review_answerComment(commentId, answer, why)`: the action's own tool (one job, one tool: the A8 guard refuses a run tool beside an action),
  narrowed to the execution's reviews: the answer is stored in PowerLoom, never posted to Azure DevOps. Kept in the decision log as an
  assumption.
- `review_fix(prId, why)`: `review_createFixTask`'s code (`POST /api/reviews/{prId}/fix-task` with the run's id, `ReviewFixRunScope`
  checks the scope again): the one fix task for the open comments, made a worker task of the execution (parent = the entry's task), so the
  Coordinator waits for it like any worker's. In an Ask flow the first call asks the person to approve the fix agent and starts nothing; the
  API checks that approval too (a person's Approve of the fix agent's worker question for the execution), so a call that skips the runner
  meets the gate. The review must be of the execution's vault and PBI or work branch. Kept in the decision log.

## Records kept with the task: decisions and checklist
Part of the "Coordinator tools" grant, for any agent that has it (not only the Coordinator, not only in a flow).
- `record_decision(what, why, assumption)` adds a decision; `assumption` marks one taken without a person (as on an
  Auto run). Decisions can't be edited or removed.
- `plan_update(items)` saves the whole checklist (`item`, `state`: pending, in-progress, done, blocked), replacing the
  saved one; an empty list clears it.
- Caps: 40 decisions (a full log refuses the next), `what` 300 and `why` 600 characters, 30 items of 200 characters.
- Written at once (run outputs `coordination-decision`, `coordination-plan`), so they stay when the run is stopped. They
  belong to the writing run's own task, under `coordination` in the task's data: deleted with the task, and dropped
  when another flow execution claims it. A re-run's copy of a task begins without them.
- The task's next run reads them in its first message (a continued conversation in its continuation note), except on
  Re-run. The run page shows what that run recorded; the execution's Coordination shows each task's record.
- Not offered in a chat or an agent session: neither has a task.

## What the worker is
The worker runs with its own Config, prompt and skills, over no task row (a session makes no task). It sees the
session's limits in its use notes (not its own agent's), is asked to record a partial `write_result` early, and a limit or
a stop still leaves its partial answer. It has:
- no hand-off, task creation, fact, capture, estimate, bug or failure tools, and none of the four session tools (**no
  recursion**);
- none of the grants that write outside the run or hold something a run's end cleans up: Browser, DevHub, Sandbox,
  GitHub (write), Local SQL (both), estimates, bug reports (`BLOCKED_IN_SESSION`). Reading grants (repositories,
  Confluence, Read SQL, Azure DevOps, GitHub read, web, docs, `ref_read`) stay. The Inspector stage lifts the sandbox
  rule for its own preset.
- of its granted user actions, only the reads that need no person's yes.

## What is recorded
Each message is a run of its own: `agent_run.stage` is the worker, `parent_run_id` the caller's run, and every message
after the first also has `continues_run_id` (the same provider conversation chain). The worker's answer is its run's
`run_result` (no task, no PBI). The run belongs to the vault of the run that started the session (`runInVault`), and is
deleted with it (cascade). The caller's run page lists them under "Agent sessions" (worker, what it was told, first line of
the answer, cost, each linking to the worker's run); the worker's own page says "Started by RUN-n". The caller's task or
execution is reached through that run. Session ids (`session-1`, …) and states live in memory for the caller's run.
