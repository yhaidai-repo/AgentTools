---
name: powerloom-create-branch
description: "Create or reuse a work item's git branch in any repo: \"#<id> <title>\", PBI-<id> or TASK-<id> → <type>/<id>-<short-description> from the repo's base. Reuses the run's or stored branch, puts a child item on its top parent's branch unless it has its own, never pushes, uses a worktree when another branch has active work. Use when asked to create, start or open a branch for a task, PBI or bug."
metadata:
  audience: powerloom
  category: tools
---

# Create or reuse a work item's branch

Be short. Never push, and never commit, stash or discard someone's changes unless the person (or the run's instructions)
said so in words. One work item, one branch: reuse before you create.

## 0. Inside a PowerLoom run: the branch is already there
A run that writes code gets its branch from PowerLoom before it starts. The runner opens one worktree per repo and branch,
kept between runs: for a PBI and its child items, the branch stored on the PBI at its first run (a child item may have a branch of its own, set by a person) (by default
`<type>/<top id>-<short-description>` from the top item: `bugfix` for a Bug, `feature` otherwise; older PBIs keep the
`powerloom/pbi-<top id>` they started with); for a task without a PBI, `powerloom/task-<root id>`. The first time it starts from the
base the **Base** rule (step 1) gives; PowerLoom applies that rule in code (`WorkBases`) and stores the base on the PBI
(`Work branch base:` in `ref_read`), so planning, implementation and review all use the same one. The runner fetches that base
before each run and refuses one the remote doesn't have.

- Your run's instructions name it (`Branch: <branch> (from <base>)`) and your working folder is its worktree: work there.
- A hot-fix whose base nobody said gets no worktree: PowerLoom asks a person for it (one question per PBI) and the task waits for
  the answer; your instructions say so. Plan or build nothing, ask nothing more about the base, end blocked, and never take a base
  as an assumption, also on Auto.
- A PBI whose active pull request in your repo comes from another branch gets no worktree either: end blocked with the reason your
  instructions give, so a person sets the work branch to the pull request's source branch.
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
| Pattern | The request's or the repo's branch pattern, else the **Name** rule below. |
| Base | The **Base** rule below. Never assume a branch name. |

**Base**, first match wins:
1. Given by the person (e.g. `release/26-6`) → use it. For PowerLoom's runs to use it too, set it on the PBI with `pbi_saveBranch` or
   `pbi_update` (`base`; empty clears it) after the person's yes.
2. The PBI says it: the base decided last on the top item or any item under it, by a person's `pbi_saveBranch` / `pbi_update` or by the
   newest answered question's `baseBranch` answer (`Work branch base:` shows it). A later answer replaces an earlier base; a setting makes
   earlier answers stop counting. Only the `baseBranch` answer counts: a free-text answer such as "do it from the production branch" names
   no branch. A base its Azure DevOps repo doesn't have is refused when set and asked again when answered.
3. A hot-fix (tag `hot-fix` or `hotfix`, any case, on the item or any of its parents) with no base from 1–2 → **ask** which branch it is
   built from and that release's DB script folder; never assume, also on Auto approval. PowerLoom's runs ask it themselves: one blocking
   question per PBI with the fields `baseBranch` and `scriptFolder`, no recommended option, no defaults.
4. `source_branch:` in the index (`<key>-index`) of the vault project whose `repo:` names the repo (its folder name, any case).
5. `origin/development` if the remote has it, else `origin/main`.

**Name**: `<type>/<id>-<short-description>`. The type is `feature`, `improvement` or `bugfix` (lowercase); the id is the top item's (a child item's own branch uses the child's id).
`<short-description>`: the first five words of the title, at most 40 characters, joined with `-`, in their own case. Spaces, `-`, `_`,
`/`, `.`, `:`, `;` and `|` split words; any other character that isn't a letter or digit is dropped (`R&B` → `RB`, `customer's` →
`customers`). Left out: the item's own id, ids marked with `#` (`#30255`), and the filler words a, an, the, and, or, of, to, for, in,
on, at, with, by, from, as, is, be (a title made only of them keeps them). Other numbers stay (`Release 2026`). A title with nothing
left gives `work`. `#26885 Transactions management feature` → `feature/26885-Transactions-management-feature`;
`#36973 DC Medicaid R&B restore, move #30255 logic` → `feature/36973-DC-Medicaid-RB-restore-move`.

The same **Base** and **Name** rules are kept in the installed `create-branch` skill (and in its code: `WorkBases`, `repoBaseBranch`, `WorkBranchNames`); change them together.
Check the result: `git check-ref-format --branch "<branch>"`.

## 2. Resolve the work item in PowerLoom
Use `ref_read`: a run's tool, or the PowerLoom MCP server's in a chat.

1. `ref_read PBI-<id>`. A child item names its parent (`<parent-pbi id="<parent id>">`, and `PBI-<parent id>` among the
   related references) and is worked on the parent's branch unless it has a branch of its own (step 3). Read the parent the same way, up to the item with no parent:
   that top item is the one the branch belongs to, at any depth.
2. A task: `ref_read TASK-<id>`. It has no `Work branch:` line. A task of a PBI works on that PBI (go to step 1). A task
   without one works on its root task (follow `parent` up): build the name from the root task (`<root id>-<root title>`)
   and say that PowerLoom's own runs on it use `powerloom/task-<root id>`.
3. `Work branch:` (PBIs only) is the branch PowerLoom stored at an item's first planning or implementation run, `Work branch base:`
   the base it starts from (`-`: the repo's base). Read the `Tags:` line and the answered questions too, for the **Base** rule. The item's
   own line wins (a child item's own branch, or the one it took from the top item; it stays when the item gets another parent later), then the top item's.
   - Set, and the branch is in this repo (step 3 finds it locally or on the remote) → reuse it, don't make a new name.
   - Set, but found nowhere: a run's branch lives only in the runner's worktree and is never pushed. Build the normal name
     from the top item (`#<top id> <top title>`) and say that PowerLoom's own runs keep using the stored branch.
   - `-` on both → nothing is stored yet: build the name from the top item the same way. For a child item also offer its own name,
     built the same way from the child (`#<child id> <child title>`, the top item's type folder). To make PowerLoom's own runs use
     the branch the person picks, show the name and, on their yes, set it with `pbi_saveBranch` (the PowerLoom MCP server).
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
