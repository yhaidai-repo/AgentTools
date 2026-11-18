---
name: powerloom-create-branch
description: "Create or reuse a work item's git branch in any repo: \"#<id> <title>\", PBI-<id> or TASK-<id> → <type>/<id>-<short-description> from the repo's base. Reuses the run's or stored branch, puts a child item on its top parent's branch, never pushes, uses a worktree when another branch has active work. Use when asked to create, start or open a branch for a task, PBI or bug."
---

# Create or reuse a work item's branch

Be short. Never push, and never commit, stash or discard someone's changes unless the person (or the run's instructions)
said so in words. One work item, one branch: reuse before you create.

## 0. Inside a PowerLoom run: the branch is already there
A run that writes code gets its branch from PowerLoom before it starts. The runner opens one worktree per repo and branch,
kept between runs: for a PBI and all its child items, the branch stored on the PBI at its first run (by default
`<type>/<top id>-<short-description>` from the top item: `bugfix` for a Bug, `feature` otherwise; older PBIs keep the
`powerloom/pbi-<top id>` they started with); for a task without a PBI, `powerloom/task-<root id>`. It starts from the repo's base branch
the first time.

- Your run's instructions name it (`Branch: <branch> (from <base>)`) and your working folder is its worktree: work there.
- Don't make, switch or rename branches, and don't add worktrees: the next run on the item opens this branch again, and
  work on any other branch is lost to it.
- The worktree shell refuses `push`, `fetch`, `pull` and paths outside the worktree by design; don't look for a way around it.
- A run that has no worktree but needs one, or that finds the worktree on the wrong branch, reports it as a blocker
  (`write_result`, status blocked, with what it found) instead of fixing it with git.

The rest of this skill is for a chat or a shell of your own (Claude Code, Codex, a terminal), where nothing has made the
branch yet.

## 1. Inputs
| Input | Rule |
|---|---|
| Repo | The repo the request names, else the current folder's git root. A PowerLoom repo: its name in PowerLoom's repo catalogue (`<repo>`). Not a git repo, or unclear → **ask**. |
| Work item | `PBI-<id>`, `TASK-<id>`, a bare id, `#<id> <title>`, or a link to an item a sync source brought in. Resolve it in PowerLoom first (below). PowerLoom unreachable, or the item isn't in it → go on with the item as given and say so. |
| Type | The type folder. Given in the request, or by the repo's own rules (a contributing guide, an agent instructions file) → use it. Else ask, offering the defaults `feature`, `bugfix`, `improvement`. Never guess it from the title. |
| Pattern | The request's or the repo's branch pattern, else `<type>/<id>-<short-description>`. |
| Base | Given in the request → use it. Else the base branch set for the repo in PowerLoom's repo catalogue (PowerLoom's settings list it per repo; empty means not set). Else the remote's default: `git -C <repo> symbolic-ref --short refs/remotes/origin/HEAD` (without `origin/`). Nothing found → **ask**. Never assume a branch name. |

`<short-description>`: three to six words that say what the work is, joined with `-`, not the full title. Drop other ids and
filler, keep the case, letters, digits and `-` only (`A&B` → `AB`; no `,` `#` `&`). `#<id> <title>` →
`<type>/<id>-<Short-title-words>`. Check the result: `git check-ref-format --branch "<branch>"`.

## 2. Resolve the work item in PowerLoom
Use `read_ref` (agents) or `ref_read` (the PowerLoom MCP server in a chat).

1. `read_ref PBI-<id>`. A child item names its parent (`<parent-pbi id="<parent id>">`, and `PBI-<parent id>` among the
   related references) and is worked on the parent's branch. Read the parent the same way, up to the item with no parent:
   that top item is the one the branch belongs to, at any depth.
2. A task: `read_ref TASK-<id>`. It has no `Work branch:` line. A task of a PBI works on that PBI (go to step 1). A task
   without one works on its root task (follow `parent` up): build the name from the root task (`<root id>-<root title>`)
   and say that PowerLoom's own runs on it use `powerloom/task-<root id>`.
3. `Work branch:` (PBIs only) is the branch PowerLoom stored at an item's first planning or implementation run. The item's
   own line wins (it stays when the item gets another parent later), then the top item's.
   - Set, and the branch is in this repo (step 3 finds it locally or on the remote) → reuse it, don't make a new name.
   - Set, but found nowhere: a run's branch lives only in the runner's worktree and is never pushed. Build the normal name
     from the top item (`#<top id> <top title>`) and say that PowerLoom's own runs keep using the stored branch.
   - `-` on both → nothing is stored yet: build the name from the top item the same way. To make PowerLoom's own runs use
     the same branch, show the name to the person and, on their yes, set it with `pbi_saveBranch` (the PowerLoom MCP server).
   - Never create a `powerloom/…` branch from the base yourself: those names belong to the runner.
4. Before creating, look for a branch of the top item under any type: `git -C <repo> branch -a --list "*/<top id>-*"`.
   Found → step 3's "exists"; its type folder is the type, don't ask for one.

## 3. Checks (stop and report on any hit)
```bash
git -C <repo> fetch origin <base>
git -C <repo> show-ref --verify --quiet refs/heads/<branch>      # exists locally
git -C <repo> ls-remote --exit-code --heads origin <branch>       # exists on the remote
```
Base not on the remote → ask. Branch exists → say where, and ask whether to check it out instead. A branch checked out in
another worktree (`git -C <repo> worktree list`) can't be switched to: offer that worktree, or ask.

## 4. Active work?
Changes = `git -C <repo> status --porcelain` is not empty. Submodule changes = paths `git -C <repo> submodule status` lists
(pointer moved, or changes inside).

| State | Action |
|---|---|
| Clean | Main folder (below). |
| On `<base>`, with any changes | **Ask**: move the changes to the new branch, or discard them? Move → main folder; `switch -c` carries them. Discard → only after a clear yes: `git restore --staged --worktree .` for files, `git submodule update --init <path>` for submodules; untracked files go only when the person names them. Then main folder. |
| Another branch, only submodule changes | Main folder; the submodule changes carry over. No worktree. |
| Another branch or a detached HEAD with file changes, or a merge, rebase or cherry-pick in progress | Active work → worktree (below). |

**Main folder:**
```bash
git -C <repo> switch <base>
git -C <repo> pull --ff-only origin <base>
git -C <repo> switch -c <branch>
```
`pull --ff-only` fails (the local base diverged, or carried changes conflict) → stop and report; don't merge or reset.

**Worktree** (the main folder stays as it is), at `<repo parent>/<repo name>-wt/<branch>` unless the repo or the request
names another place; it starts from the `origin/<base>` step 3 fetched:
```bash
git -C <repo> worktree add --no-track -b <branch> "<path>" origin/<base>
```

## 5. Report (five lines at most)
- Branch, base and its commit (`git -C <location> log -1 --format="%h %s"`); nothing pushed.
- Where: main folder, or the worktree's path and why (current branch and number of changed files).
- Worktree only: ignored files (build output, packages, local settings) aren't copied, so restore and build first.
  Remove it with `git -C <repo> worktree remove "<path>"`.
- The work item it belongs to, the top item when that differs, and any assumption made.
