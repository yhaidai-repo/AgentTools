# PowerLoom Flow

An N8N-like canvas for agent workflows: today's agents as nodes, **required** (solid) and
**optional** (dashed) edges. One scrollable **workspace** at `/` shows every flow of the vault as a pipeline, edited in place. A flow runs for a PBI or a task; the execution is the group of tasks the flow engine
creates, one per agent node. Design and plan: the vault notes `powerloom-flow-design` and `powerloom-flow-plan`.

## Run
- Dev, against the compose stack's database and API: at the repo root
  `DATABASE_URL=postgres://<user>:<password>@127.0.0.1:5442/<db> POWERLOOM_URL=http://127.0.0.1:5180 npm run powerloom:dev:flow`
  (the Postgres values are `PowerLoom/.env`'s `POSTGRES_*` and `DB_PORT`; the API port is `POWERLOOM_PORT`), then open
  <http://127.0.0.1:3120>. Save, Run, Delete and Cancel write to that database through the API.
- Compose: service `flow` in `PowerLoom/docker-compose.yml` (same image as web, host port `FLOW_PORT`, default 3120).
- Checks: `npm run typecheck -w @powerloom/flow`, `npm run test -w @powerloom/flow`, `npm run build -w @powerloom/flow`.

## Environment
| Variable | Default | Used for |
|---|---|---|
| `DATABASE_URL` | – (required) | every read: flows, executions, agents, the vaults, the Run popover's PBIs and tasks |
| `POWERLOOM_URL` | – (required for writes) | the flow actions (`flow.save`, `flow.move`, `flow.delete`, `flow.run`, `flow.cancel`, `flow.rerun`, `flow.startOver`) through `@powerloom/client` |
| `WEB_URL` | `http://127.0.0.1:3100` | the links into the web app (Management): header (Management ↗), task, agent and PBI pages (runs open in Flow) |
| `CONFIG_URL` | `http://127.0.0.1:3130` | the header's Configuration ↗ link |
| `FLOW_AGENTS_STUB` | unset | `1` serves a fixed agent palette instead of `agent_config.agent` (a PC without the stack; reads of flows still need the DB) |

The web app links back with `FLOW_URL` (default `http://127.0.0.1:3120`): the header's "Flow ↗" and the `flow FX-nnn`
tag on a task of an execution (`local_item.flow_execution_id`).

## What is real (phase 3)
- **Reads** go straight to Postgres with `@powerloom/core`'s drizzle reads (`readFlows`, `readFlow`,
  `readFlowExecutions`, `readFlowExecution`), as the web reads its pages; the agent palette comes from
  `agent_config.agent` (`lib/agents.ts`); the Run popover's PBIs and open tasks from `work_item` and `local_item`
  (`lib/targets.ts`). The vault is the web's cookie `powerloom_vault` (shared on 127.0.0.1), else the first vault
  (`lib/currentVault.ts`); the header has the shared vault switch (`VaultSelect` from `@powerloom/ui`, which writes that cookie), adding and removing vaults is in the Configuration app.
- **Writes** are actions run through PowerLoom's API (`lib/actionContext.ts`, like web's `runWebAction`), from
  server actions in `app/actions.ts`: Save → `flow.save` (PowerLoom validates the definition, also each node's kind
  against its agent's `handles`, and bumps the version; problems show inline), moving a pipeline → `flow.move` (only
  `flow.position`: no version bump, the saved time stays), Delete → `flow.delete` (refused while an execution runs),
  Run → `flow.run` (the engine creates the first nodes' tasks; the agents hand off to the nodes they call), Cancel → `flow.cancel`.
- The browser keeps only two per-viewer conveniences, in `localStorage` per vault (`lib/workspacePrefs.ts`): which pipelines are collapsed and the viewport.

## Loops
- Calls that form a closed circle are a loop (the rules are the API's: `FlowLoops`). The canvas shows a chip `↻ n` on the call that closes the loop, on a spot no card covers (`LoopChips`, `lib/loopChips.ts`, `lib/loopChipPlace.ts`): the maximum passes through the loop (1 to 20, default 3: 3 means the loop runs at most 3 times, 2 hand-backs). It lives on the call that closes the loop (`edge.data.loopMax`) and is saved as `loops[].max`; it shows only while the calls form a valid loop.
- A save refused for a loop problem (a cycle of required calls, a required call out of a loop, overlapping loops) shows the API's message above the frame, naming the cards by agent and task kind (`lib/problemLines.ts`).
- An execution's card and page say "round n of N" and, once the loop ended, "loop limit reached" or "exited" (`LoopFacts`, from `FlowExecution.loops`).

## Pages
| Page | Does |
|---|---|
| `/` | the **workspace**: palette on the left, one canvas with every flow of the vault as a pipeline (see below). `?flow=<id>` opens the view on that pipeline |
| `/flows/new`, `/flows/<id>` | redirect to `/` (`/?flow=<id>` for a flow) |
| `/executions` | the vault's executions, newest first, filter by flow; status, progress = done steps / steps reached (non-skipped); a step no caller called (only optional calls lead to it, its callers are done) reads "optional, not called" and doesn't count in the progress |
| `/executions/<id>` | one page for the execution: a stations line (`@powerloom/ui`, the PBI page's metro line) with one station per agent node in flow order (passed, current, ahead, skipped, failed; time and runs under each; a note for a blocked step or a disabled agent), **Current run** (agent, task, elapsed time, link to the web run page), **Results** (one card per task in the order the tasks first ran: its agents, its runs with their outcomes, and what they wrote as markdown, every result with its versions behind a picker, the shared `ResultBlock` of `@powerloom/ui`; `?v=` picks a version); links to Runs and Tasks scoped to the execution; Cancel while a run works; **Continue** (a failed, cancelled or done execution, or a running one between runs with a stopped step: it is the button then and Cancel moves to the ⋯ menu; on a done execution it first asks which steps, only done ones choosable; a stopped step that waits for a person's item is left to it and the page points to the item) and **Re-run** (any state, in the ⋯ menu; a running one is cancelled first; a new execution from the start), each behind a confirm window that names the steps and says the runs are paid (`flow.rerun`, `flow.startOver`: the tool names are the older ones); "Started by: Re-run of FX-n" / "Re-run as FX-m" link the executions; polls `/api/executions/<id>` every 3 s while running |
| `/tasks` | the tasks of flow executions (`?flow=<id>` or `?execution=<id>` narrows them, shown as a removable chip), what waits on you first; status and kind pills, period, PBI filter; Cancel, Continue and Re-run for the ticked ones |
| `/tasks/<itemId>` | one task, the web app's task page (`ItemView` of `@powerloom/ui`) with Flow's actions: edit, close, notes, files, finding, Continue, Re-run, Cancel, Delete; no redirect to a PBI page |
| `/api/executions/<id>` | the execution as the page draws it (JSON) |
| `/api/targets` | the Run popover's PBIs (with active Azure DevOps) and open agent tasks |

## The workspace
- **A pipeline** is a framed group (a React Flow parent node); its agents are children with `extent: "parent"`.
  The frame starts at the smallest node position minus a padding and grows with its nodes, so negative positions fit; a node
  sits in the frame at its definition position minus that origin, and a node not moved keeps its exact saved position (no
  float arithmetic edits a definition). Canvas ids are `<flowId>/<nodeId>`; `toSavedDefinition(nodes, edges, prefix)` strips the
  prefix, so a saved definition holds none. Edges can't cross pipelines.
- **Header** (drag it, or the frame's empty area, to move the pipeline): name, version, unsaved mark, Save, Run, collapse, delete and a chip
  linking to the execution that runs now. Each pipeline keeps its own dirty state, and Save runs `flow.save` for that flow only.
- **Trigger and approval** sit in the header beside the name, saved with the pipeline (`flow.save`): the sync event that starts the flow (None, New bug, New PBI, PR assigned, New PR comment (one event per PR and sync, listing the new comments), New mail, which opens its small filter in the same menu: mailbox, sender, subject contains, require DMARC pass; the pill then names the sender; the syncs always publish them, and an event no flow listens to is only recorded) and the flow's approval, Ask or Auto, for every execution. A note says when other flows share the trigger: each event starts a paid run per flow. Executions say "Started by: New bug 12345" (or "by hand"), and the execution page lists the bugs its tasks found.
- **Position** is `flow.position`: where the definition's (0, 0) sits on the canvas, saved by `flow.move` when a pipeline is
  dropped, with no version bump. **No overlaps:** after a load, and whenever a frame grows (a node dragged out, an agent dropped,
  a collapsed pipeline expanded), the pipelines below move down by what is needed and their new places are saved with `flow.move`;
  moving a pipeline by hand pushes nothing. A flow without a
  position stacks below the others; a new pipeline (New pipeline) starts empty below the lowest one, for the palette to drop agents into, and is
  saved by its first Save (its place is stored with it).
- **Palette:** a drop lands in the pipeline under the pointer, outside every pipeline nothing happens; a click adds to the
  pipeline last worked in (or the only one).
- **Search** by name or id dims the other pipelines and fits the view to the matches. **Collapse** shows the header only.
- Leaving the page (closing, reloading or following a link) asks first while a pipeline has unsaved changes; the back button isn't covered.
- Code: `components/Workspace.tsx` (canvas, drop, search), `PipelineGroup`, `PipelineHeader`, `useWorkspaceGraph` (state and
  actions), `lib/workspace.ts` (pure mapping, layout, dirty check, search).

Screenshots: `docs/` (phase 0 `01`–`05`; they show the mocked prototype, phase 3 has none yet).

State and next steps: `PowerLoom/docs/flow-handoff.md`.
