# The backlog tree

PowerLoom writes each vault's notes into one tree under the backlog vault, `<backlog root>/<vault>/` (`Backlog:Root`, mounted as
`BACKLOG_MOUNT` for the agent runner). Only PowerLoom writes it; it is outside every repo. A note is always rendered from the
database, so the tree can be rebuilt from it.

```
pbi/PBI-<id>-<slug>/PBI-<id>.md                a work item's note; a child nests the same way inside its parent's folder
  PBI-<id>-refinement.md, PBI-<id>-design.md   the latest refinement and design
  attachments/ATT-<n>-<name>                   the work item's files
  questions|research|items/<itemId>.md         the items that are not tasks (items/: human tasks, findings, reports)
  management/<taskId>.md                       a task outside a flow
  flows/FL-<id>/FX-<n>/<taskId>.md             a task of a flow execution
    <taskId>/RUN-<n>/result.md, assets/        each run's result, and room for what the run made
    <taskId>/attachments/ATT-<n>-<name>        the task's own input files
tasks/<taskId>.md                              a task without a PBI, with <taskId>/RUN-<n>/… and <taskId>/attachments/ beside it
```

## One place computes paths

`BacklogTree` (C#, `Infrastructure/Backlog`) builds every path; `BacklogLayout` decides its parts from the database (the parent
chain, the execution a task belongs to); `BacklogRelocator` moves what changed place. The note writers (`PbiNotesRenderer`,
`TaskNotesRenderer`), the result and attachment writers and the startup move all go through them. The ref resolver
(`read_ref`, `packages/core` `refFile`) reads the stored paths and names the file a `PBI-`, `TASK-`, `RUN-`, `FX-` or `ATT-`
reference is in; `treeFiles.ts` derives a task's run folder from its note path.

- **A slug is stable.** It is made from the title once (accents dropped, `Über` is `uber`; a title with no Latin letters gives
  the id alone); a renamed work item keeps its folder, and so does one whose level's cap changed. A slug is at most 40
  characters at the top, 24 one level down, 12 two levels down and none below.
- **A re-parented child moves with its notes**, and the stored paths under the moved folder follow.
- **A task's place follows its flow execution**: `data.flowExecutionId` puts it under `flows/<flow>/<execution>/`, else under
  `management/`. `FX-<n>` is the stable key (unique across the vault); the `FL-<id>` folder is the execution's flow, which
  never changes, or the flow the engine recorded on the task when the execution is gone.
- **Safe paths.** Names use `A-Za-z0-9._-`, never end in a dot, are no Windows device name, and stay under 210 characters in
  all (a work item's folder under 150, an upload's name is cut to what is left; a tree too deep for that, about nine levels, is
  refused with a message, and a work item that has a valid path keeps it).
- **Deleting a work item** removes its folder with everything in it, the child items nested in it too (they are deleted with
  it), except the notes a row still names: a child that was re-parented but not moved yet keeps its notes there until its next
  render moves them. Deleting a task removes its note and keeps its runs and files. The cleanup trashes only a closed folder
  directly under `pbi/`, and only when every child item in it is settled; it saves each nested child's `## Notes` and moves its
  chat and review notes too. A folder that still holds the notes of a work item outside it (a child re-parented but not moved
  out yet) is left in place until that child has moved. Neither the delete nor the cleanup does anything while the backlog
  folder may not be mounted.

## The move

On every start `BacklogTreeMoveStartup` takes each vault's notes from the layout of stage 1 into the tree
(`BacklogTreeMover`). It plans every move from the database and the disk, checks each target (valid path, not taken, no other
move has it), then moves, bytes untouched, so encoding and line endings stay. Nothing is replaced or deleted: what cannot be
placed stays and is logged. A second run plans nothing. `Backlog:MoveOnStartup=false` turns it off. It never looks at the
vault's own files (a `.git` folder, `.trash`, files no row names).

- **Crash safe.** A file moves first and the stored paths follow in one transaction. A crash between them leaves the file in the
  new place and the path in the old: the next plan sees the file at the target and only rewrites the path.
- **Not mounted.** A vault's backlog folder that is missing or empty while notes are recorded for it is not moved into or written
  to (the move, every render, the index, the delete, the cleanup and the chat note say so and stop). A folder that is not on disk
  is never "moved" in the database. Every write goes through `BacklogFiles`, which refuses to create a vault's backlog folder
  (`BacklogNotMountedException`) unless the vault has no notes recorded yet.
- **One failed step does not stop the rest.** A step that fails (a file error or a database error) is logged; steps that do
  not depend on it still run; a parent loop of any length is refused in the plan, its members stay where they are. A folder is
  not moved to a place where one of the files in it would be over the path budget; a task upload whose name does not fit the
  task's folder is moved with its name cut. Legacy `RUN-<n>.md` notes are converted wherever they are, also in a task folder that moved first.
- **Renders wait.** Nothing renders into the tree, and no delete or cleanup runs, until the move at start has finished
  (`BacklogMoveGate`), whatever it did.

## Agent working files in worktrees

GSD's `.planning/`, the `.claude/` install, Codex's folder and run scratch stay in the worktree, where the tools need them, and
never reach git history:

- The repo cache lists them in the clone's `.git/info/exclude`, which every worktree reads (`excludeAgentFiles`).
- What a commit and a branch add is checked, from git's own answer (`git diff --diff-filter=A`): `RepoCache.commitAll` throws a
  `CommitRefusedError`, `RepoCache.pushBranch` (with the base) refuses a branch whose commits add one, and `write_implementation`
  does not save a build for such a branch. The branch is read as a whole and commit by commit, so a file added in one commit
  and removed in the next is found too. A file the base already has is never refused, `.claude/` ones included.
- The worktree shell also refuses an obvious `git commit` (or GSD's `commit`) early, naming the paths (`commitRefusal`). It
  reads the command, so it can be got around; the checks above are the ones that count.

## Templates

One C# renderer writes every note's body from a template. PowerLoom ships a default for each (`Features/Pbis/Notes/Templates/`,
embedded), and a vault overrides one by putting the file in the backlog vault's `_templates/`. PowerLoom writes nothing there.

| Template | Used for | Placeholders |
|---|---|---|
| `pbi.md`, `bug.md` | a work item (a `Bug` type takes the vault's `bug.md`, else its `pbi.md`, else the shipped `bug.md`) | `id title facts description acceptance_criteria` and `ado_id ado_url ado_type ado_state status iteration area assigned_to priority tags created updated`; regions `refinement`, `items` |
| `task.md` | an action task (and an old research result) | `id title action pbi parent status assignee body goal details` |
| `human-task.md` | a human task | `id title kind pbi parent status assignee details answer` |
| `question.md` | a question: the question, why it matters, options with the recommended one marked, the answer, and the hand-off package collapsed as Context | `id title kind pbi parent status assignee question why options answer context` |
| `finding.md` | a finding: what was found, impact, suggested action, evidence, the answer | `id title kind pbi parent status assignee finding impact suggested_action evidence default options answer` |
| `result.md` | a run's result | `id title pbi task agent status body evidence` |

- `{{name}}` is replaced by its value; `{{?name}}…{{/name}}` stays only when the value is not empty; an unknown name stays as
  written, so a typo shows. The frontmatter is always written by PowerLoom.
- A header and fixed sections, nothing else: `facts` and the optional blocks leave out what a work item does not have.
- **Overriding.** The file is read on every render. A file that is blank, or still equals the text older versions seeded to
  `_templates/pbi.md`, is not an override (the new default applies).
- **`## Notes` is the user's.** Everything from the `## Notes` heading to the end of the file is kept as it is on every render,
  whichever template made the note; a note an older version wrote without the `<!-- powerloom:user-notes -->` marker keeps its
  notes and gets the marker. A quoted marker or `## Notes` line inside generated text (a comment, a result) cannot take over.
