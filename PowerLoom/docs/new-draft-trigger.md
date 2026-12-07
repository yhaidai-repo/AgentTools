# New draft trigger (`vault.newDraft`)

Agents capture verified facts as drafts in the vault's `draft/` folder (`vault_capture`); the Tech-writer moves one draft per task into
the docs vault. Syncs and scans make no agent task (user decision 2026-11-11), so a new draft waits unless something hands it to the
Tech-writer. A flow whose trigger is **New draft** is that something, and PowerLoom ships one (see the end).

## What happens
1. **The scan raises the event.** The draft scan (every 10 minutes per active vault, `ScanVaultDrafts`) lists the vault's drafts and, for
   each draft it has not seen, publishes one `vault.newDraft` event, at most 20 per scan (the rest follow on the next scan). The subject
   key is the draft's capture id (`draft:<captureId>`): VaultCapture writes a new GUID, `captureId`, into the front matter when
   it creates a draft, an append keeps it (the front matter is copied as it is, however the file is replaced), and `drafts` returns it.
   An event is recorded once per vault and key, so a draft that waits, is appended to or is renamed never repeats, and one merged
   (deleted) and captured again, even on the same day, has a new id and is new. A draft without a capture id (an old one, or written
   by hand) is keyed `name:captured`. Events recorded as `name:captureId` before this still count. The payload carries the draft (`name`, `title`, `project`,
   `captured`, `source`, `target`, `path`). Like every sync event it is always published: with no flow listening it is only recorded
   (outcome `no-flow`).
2. **The first scan of a vault seeds.** The drafts already there are recorded as `seeded` and raise nothing; the vault setting
   `vault:<name>:newDraftTriggerSeeded` marks it done (written with `insert … on conflict do nothing`, so two scans at once don't fail).
   Without it, adding a New draft flow would start a paid run for every old draft. A vault whose folder is missing (not mounted) is an
   error of the scan (VaultCapture `drafts` and `is-draft` answer `ok` false), so no marker is set until the vault is there; the drafts
   it holds then are seeded, not fired.
3. **A draft with an unfinished docs task is skipped.** A draft named in the `draft` field of an open, in-progress or blocked docs task of
   the vault (a hand-off made it) is recorded as seen (`seeded`) and raises nothing. It stays seen after that task ends; what happens to a draft that is still there then is "Leftover drafts" below.
4. **The flow run makes the task.** Each flow of the vault with the trigger runs once for the event, in one execution each, on a **new
   docs task** the run creates for the first agent: title `Merge "<title>"`, body = the draft's name, data `draft`, `path`,
   `project`, `target`, `source`, `captured` (what the Tech-writer reads, `DraftTaskData`) and `createdBy: flow`, no PBI. The scan itself
   creates no task. The execution shows **Started by: New draft `<name>`**.
5. **One docs task per draft at a time.** A flow run that finds an unfinished docs task for the draft (a second flow on the same draft, or
   a task made after the event was raised) is left out and the event records why (`Skipped, draft <name> already has an unfinished docs
   task.`): outcome `started` when another flow started, `skipped` when every flow was left out.
6. **Re-run** of such an execution copies the task with its draft fields, so the new run still names the draft.

## Leftover drafts: retried once, then flagged
A draft task records the draft's key (`draftKey`). When every task of a draft has ended and the file is still in `draft/`:
- **Only new leftovers are retried.** The first run in a vault records its time once (`vault:<name>:leftoverDraftsStart`). A leftover whose
  last task ended before it gets no retry: it is flagged at once (`draftStuck` and `draftNotRetried`), listed as
  `draft left before retries began`.
- **Two days after** the last one finished (done, or blocked because its failed attempts ran out), the scan raises one more event, subject
  `<key>:retry`, so the flow makes one more task. A task that gave up is cancelled first (one docs task per draft). A task blocked for a
  person (budget, a stop, a question) or cancelled by a person is not retried, and nothing is retried while no flow listens.
- **After the retry** ended too, no more events are raised: the last task gets `draftStuck` (the draft's task ids) and the vault review
  lists the draft as `draft stuck after retry` (`list_waiting_drafts`). The same list holds drafts older than 14 days with no merge task
  open. The review reports each one as a finding naming the draft's path, which keeps it off the list while the finding is open.
- The Tech-writer ends a draft whose facts a note already holds with `close_draft` (the note must exist and a reason is required): the
  draft is deleted and the task's result records both.

## Things to know
- A restored vault (removed and added again) keeps its markers and events, so drafts added while it was removed raise the event at the first
  scan after the restore.
- A renamed draft with a capture id raises no new event, and its waiting task follows the new name and path. One without a capture id is new
  under its new name.
- A draft that is deleted before its run starts still has its task: the scan ends the task as done ("The draft is no longer in draft/").
- Approval is the flow's own setting (ask by default), as for every trigger.
- Set the trigger in the Flow app's trigger menu (**New draft**) or with `flow_save` (`trigger: "vault.newDraft"`).

## The system flow "Docs from drafts"
PowerLoom ships the triggered Tech-writer the way it ships the vault review schedule (`DocsFromDraftsFlow`, saved through `FlowCatalogue`):
- One **Tech-writer** node (task kind `docs`), trigger **New draft**, approval **Auto** (the Tech-writer's findings still go to the user).
- It is made when a vault is added (`AddVaultEndpoint`) and by the draft scan of a vault that has none yet (`ScanVaultDraftsHandler`, before
  the events are handled), so the vaults that exist get it at their first scan. The vault setting
  `vault:<name>:docsFromDraftsFlowSeeded` records that the vault was handled (written with `insert … on conflict do nothing`), so a flow
  the user deletes or edits is never made again; a restored vault keeps its marker.
- A vault that already has a New draft flow, or a flow named "Docs from drafts", gets none (and is marked). A save that loses a race on
  `flow_vault_name_key` counts as "already there".
- When the save is refused (the Tech-writer is not configured yet, as before the agent runner's first start) nothing is marked and the
  scan tries again at the next scan; the warning is logged once per vault, not at every scan. A failure never stops the scan, and adding
  a vault never fails because of it.
- Afterwards it is an ordinary flow: edit it (more steps, ask instead of auto) or delete it.
