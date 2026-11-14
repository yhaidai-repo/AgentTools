# AE: every agent shell command in the run's sandbox (stage 1 design)

Status: design for review, 2026-11-12. Branch base: `powerloom-flow` 7c43708f. No code changed.
Plan: `D:/Claude/personal-projects/adoa/flow/powerloom-flow-sandbox-shell-plan.md`.

**Probe run for this design:** a throwaway volume plus alpine containers on this PC's Docker Desktop (Engine 29.2, API 1.53), all removed afterwards. Nothing live was touched. Results:
- Volume-subpath mounts work for folders **and for single files**.
- A read-only subpath nested over a writable one holds: writes and deletes get `EROFS`, a rename of the mount point gets `EBUSY`.
- Docker refuses a subpath that is a symlink pointing out of the volume ("path concatenation escapes the base directory").
- A subpath that does not exist fails the container start.

---

## 1. Today

### How a command flows

| Step | Where | Code |
|---|---|---|
| Claude `Bash` call: one PreToolUse hook for the main session and sub-agents | runner process | `AgentRuntime/src/adapters/claude/toolPolicyHook.ts:24-40` |
| 1. The host route takes **build/test commands only** | runner → sandbox | `routedShellCall` (`shellRouteHook.ts`); `SandboxShellRoute.run` returns null unless `isSandboxBuildCommand` (`PowerLoom/packages/agents/src/sandbox/SandboxShellRoute.ts:36`, `buildRouting.ts`) |
| 2. Every other command goes to the policy (`secretsGuard`, `workspaceGuard`, `shellAllowlist`/`gitSegment`, `request.toolPolicy`) | runner | `adapters/claude/{secretsGuard,workspaceGuard,shellAllowlist,gitSegment,controlPaths}.ts` |
| 3. An allowed command is rewritten to `env -i … bash -c` with a temp HOME | **runner container, child of the CLI** | `cleanShellCall.ts`, `shell/AgentShellEnv.ts` (cwd carried by `trap 'pwd -P > file' EXIT`) |
| 4. A routed build: the hook waits (up to 45 min, `toolPolicyHook.ts:11`), then the CLI runs a host-made replay, `cat file; rm; exit n` | runner | `shellRouteReplay.ts` |
| Codex | **no shell at all**: `shell_tool: false`, `sandboxMode: "read-only"`, network off, cwd an empty temp dir | `adapters/codex/codexOptions.ts:14,26-29` |
| Codex on the parked branch `claude/powerloom-flow-gsd-codex-3ee2ee` (uncommitted, base 483a59ea, before the hotfix) | MCP `Bash` tool → `spawn("bash")` **in the runner** | `adapters/codex/worktreeShell.ts` there |

### What the sandbox does today

| Part | Code | Note |
|---|---|---|
| Service with Docker access through the socket proxy; the runner calls it with `SANDBOX_TOKEN` | `PowerLoom/apps/sandbox/src/main.ts`, `packages/sandbox/src/SandboxClient.ts` | Live has it on: `powerloom-sandbox-1`, `-sandbox-egress-1`, `-docker-proxy-1` are running |
| Run container | `docker/sandboxContainerOptions.ts:26-46` | uid `1000:1000`, read-only root, `CapDrop ALL`, `no-new-privileges`, init, cpu/mem/pids limits, **`NetworkMode: none`**, env from `sandboxEnv()` only (no runner variables), mounts: an anonymous `/workspace` and the packages volume (read-only) |
| Restore container | `restoreContainerOptions` (`:51-67`) | The only one on `powerloom-sandbox-egress`, through the proxy with an HMAC pass (`packages/sandbox/src/proxyToken.ts`) |
| Registry | `docker/SandboxRegistry.ts` | In-memory map; `removeLeftovers` at start (own stack only, via the `powerloom.stack` label = owner prefix); `reap` past TTL. Owner = `stackOwner(runId)` = `<POWERLOOM_OWNER_PREFIX>run-<id>` (`packages/agents/src/devHubTools.ts:58-69`) |
| Commands | `docker/CommandRunner.ts`, `ContainerExec.ts` | One `docker exec` per call (`bash -lc "$1" \| tee /workspace/.out/N.log`, `timeout`, 30k-char cut); TTY sessions (`ExecSession`) for `exec_command`/`write_stdin` |
| Repo in the sandbox | `docker/RepoImporter.ts`, `packages/agents/src/sandbox/{repoSnapshot,syncTool}.ts` | A **tar copy** without `.git`/`.planning`/`.claude`/`node_modules`, made a fresh one-commit repo at `/workspace/<repo>`. A routed build re-syncs the whole copy first (`SandboxShellRoute.freshCopy`) and runs one at a time. Nothing flows back. |
| Lifecycle | `sandboxTools.ts:43-68` (lazy on first tool), `sandboxCleanup.ts`, runner `main.ts:104-112,141-145` | Opened only for agents with the `sandbox` integration. Removed at run end and orphans at runner start. TTL = agent timeout + 10 min. |
| Cleanup at service stop | `main.ts` `stop()` | Removes all sandboxes |

### What runs where

| In the sandbox today | In the runner container today (root, PID 1 = npm with every secret in its env) |
|---|---|
| `sandbox_*` tools; routed `dotnet build/test/restore`, `npm test/run build`; restores | Every other Claude `Bash` command (hotfix-filtered); the Claude CLI and its Read/Edit/Write/Grep/Glob; the Codex CLI; runner git (`repos/git.ts` with `RUNNER_GIT_CONFIG`, `CommonConfigGuard`, `guardedRepoEnv`); GSD installer (`GsdWorktreePreparer.installGsd`); **`node <worktree>/.claude/gsd-core/bin/gsd-tools.cjs planning inspect`** (`packages/agents/src/planning/WorktreePlanningFolder.ts:22`: it runs an agent-reachable file); runner writes into `.planning/` (`apps/agent-runner/src/gsdWorktreeFiles.ts:26,35,42`: plain `writeFile`, which follows symlinks) |

Worktrees live in the named volume `repo-cache` at `/repo-cache/.worktrees/<cache>/<repo>/<branch>`, with the common git dir at `/repo-cache/<cache>/<repo>/.git` (`main.ts:124`, `RepoCache.openBranchWorktree`). The volume is `adoa_repo-cache` live and `powerloom-flowdev_repo-cache` in flowdev. The runner clones as root. No guard resolves a symlink: there is no `realpath`/`lstat` in `adapters/claude/*` or `shell/*`.

---

## 2. Proposed design

**In one line:** each run gets one per-run sandbox container. It mounts the run's worktree and its repo's git dir **at the same absolute paths as in the runner**, as volume subpaths, with the control paths mounted read-only. Every `Bash` call (Claude hook) and every Codex worktree tool call executes there. The runner keeps the CLIs, the file tools, its own git, and the guards.

### 2.1 Worktree in the sandbox

| Item | Decision |
|---|---|
| Mechanism | Docker **volume subpath** mounts of the repo-cache volume (`Mounts[].VolumeOptions.Subpath`, API ≥ 1.45; verified on Engine 29.2). There is no host path to bind-mount: the volume is inside Docker Desktop's VM. |
| Path mapping | **Identical paths.** Mount targets equal the runner paths (`/repo-cache/...`), so the `.git` pointer file, the admin dir's `gitdir`/`commondir`, cwd and every absolute path an agent prints resolve the same on both sides. The replayed `cd` is a no-op mapping. `routedPaths.ts` stays only for repos *copied* to `/workspace`. |
| Mount set (in container order) | 1. `<worktree>` **rw** · 2. `<worktree>/.claude` **ro** · 3. `<worktree>/.codex` **ro** · 4. `<worktree>/.git` (the pointer file) **ro** · 5. `<common>` (= `<cache>/<repo>/.git`) **rw** · 6. `<common>/config` **ro** · 7. `<common>/hooks` **ro** · 8. tmpfs over `<common>/worktrees` (hides other branches' admin dirs) · 9. `<common>/worktrees/<name>` **rw** (own admin dir: HEAD, index). Plus today's `/workspace` (anonymous; command logs and copied repos) and `/packages` (ro). |
| Why `.git` stays writable | Agents commit (`WORKTREE_SHELL_CONTRACT`: "Commit locally with git"; GSD makes atomic commits). `objects/`, `refs/`, `logs/`, `packed-refs` and the own admin dir must be writable. Config and hooks are pinned read-only; `extensions.worktreeConfig` is already stripped by `CommonConfigGuard`, so `config.worktree` is ignored. |
| Who sends the paths | The runner, from its `RunWorktreeSlot` (never agent input). New `OpenSandboxRequest.worktree = { path, commonDir, adminDir }`. The service checks each one: absolute, normalized, under `SANDBOX_WORKTREE_ROOT` (`/repo-cache`), and `adminDir` under `commonDir/worktrees`. It converts each to a subpath of `SANDBOX_WORKTREE_VOLUME` (new config). Docker itself refuses symlink escapes. |
| Missing subpath | Fails the start, so the runner guarantees that `.claude/` and `.codex/` exist as real folders (with the preparer's ignore-all `.gitignore`) before the open. `.mcp.json` is **not** mounted: Claude gets `strictMcpConfig: true` (§2.5), so a project `.mcp.json` is never read. |
| Ownership (uid) | The sandbox and the Claude CLI run as **1000:1000**; the runner stays root. At `openWorktree` (after prepare, before lock) the runner runs `chown -R 1000:1000` on the worktree and on the repo's `objects/ refs/ logs/ packed-refs` and own admin dir, and sets setgid on those folders. `RUNNER_GIT_CONFIG` adds `core.sharedRepository=group`, so objects the root runner writes later stay group-writable for the sandbox. Control paths (`.claude/**`, `.codex/**`, the `.git` file, `config`, `hooks/`) stay **root-owned, read-only**. The sandbox git env gets `safe.directory=*` (via `GIT_CONFIG_COUNT`, since the root fs is read-only). |
| Control-path integrity between runs | Before mounting, the runner checks with `lstat` that `.claude`, `.codex` and `.git` are real (not symlinks) and root-owned. If not, it removes them and re-runs the preparer. Without this, a symlinked `.claude` would let Docker mount an agent folder, and the CLI would read the agent's settings. |

### 2.2 Per-run container lifecycle

| Event | Behaviour |
|---|---|
| Start | **Lazy**, on the run's first shell call or sandbox tool. One per run, owner `stackOwner(runId)`. A new run-level handle (`RunSandboxHandle`, made in runner `main.ts` beside `runShellRoute`) owns `RunSandbox` and is shared by the shell and the `sandbox_*` tools. Shell runs no longer need the `sandbox` integration; the image is the vault's (`SandboxAccess.image`) or the catalog's first. Cold start ≈ 1–3 s once. |
| Reuse | All calls of the run (main session and sub-agents, in parallel) exec in the same container. No sync: files are live. `SandboxShellRoute`'s one-at-a-time lock and `sandbox_sync` become unnecessary for the worktree repo. |
| Between calls | Each call runs in its own process group (`setsid`). The group is killed when the call ends, so `cmd &` does not linger. A process that escapes with a double `setsid` survives until run end, with no secrets and no network. |
| `cd` | The service's command script traps EXIT and reports `pwd -P` on a side channel, not in the output. The replay ends with `cd -- '<folder>'` when the folder is inside the worktree. Same paths, so this is the tool's own cwd tracking. |
| env | Not carried (Claude's Bash doesn't carry exported vars either; Codex execs are fresh). The fixed env is the sandbox's own plus the run's git identity (`identityEnv`) and `GSD_*`. |
| Cleanup | Unchanged: `removeRunSandbox` at run end, `removeOrphanedSandboxes` at runner start, the service's `removeLeftovers` at its start, `reap` at TTL. The worktree survives (it is in the volume). |
| Crash recovery | If the service restarts, the next call gets a 404: the handle reopens transparently (same mounts) and the call is retried once. The note in the output says shell processes were reset. If the runner restarts, the run is recovered by `recoverInterruptedRuns` and opens a new sandbox. |
| Reads after the run | `PlanWriter` reads `.planning` and `planning inspect`. It runs **before** `removeRunSandbox` and through the sandbox (§2.6); this ordering must be verified in `runAcceptedJob`. |

### 2.3 Image contents

| Need | Status |
|---|---|
| bash, git, node 24, ripgrep, jq, python3, procps | Already in `Dockerfile.sandbox` (`powerloom-sandbox`, `powerloom-flowdev-sandbox`) |
| GSD tools | **Nothing to add.** `gsd-core` is installed into the worktree (`.claude/gsd-core`, and `.codex/gsd-core` on Codex) by the runner's preparer and mounted read-only. `node .claude/gsd-core/bin/gsd-tools.cjs` runs with the image's node. For Codex's `$HOME/.codex/gsd-core` references, each exec links `$HOME/.codex/gsd-core` (tmpfs home) to the worktree's copy. |
| git version | Ubuntu noble git (~2.43) vs runner alpine git 2.54 on one repo. Fine for the files ref backend and index v2–4. The open refuses a repo with `extensions.refstorage=reftable` (needs ≥ 2.45). Option: newer git in the image (Q9). |
| `.NET`/npm toolchains | Unchanged; builds stay offline (`OFFLINE_ENV`), packages via restores |

### 2.4 Tool calls

| | Claude `Bash` | Codex shell (parked branch's MCP `Bash`, plus `Read`/`Edit`/`Write`) |
|---|---|---|
| Entry | Same PreToolUse hook. Order: **policy → sandbox host → replay**. The route no longer returns null: with a host set, every allowed call goes to the sandbox, and a host failure **denies** (fail closed). Build commands keep restore-once, the build log and the failure digest (folded into the host as a decorator). | The MCP handlers in the runner (`guardedTools` → policy) call the same host. Read/Edit/Write go to the sandbox's `FileEditor` (extended to the worktree root) and a numbered-lines read, so **no runner fs call** serves Codex file tools. |
| Why this way | Keeps the built-in `Bash` name and fields. GSD agents' `tools:` lists name `Bash`, so an MCP replacement would vanish from sub-agents. | Codex has no per-agent tool lists; MCP tools already exist there. |
| Latency | HTTP to the service plus a `docker exec` through the socket proxy: ~100–300 ms per call (to measure in A4) vs ~20 ms local. Hundreds of GSD calls add about a minute per run. | Same |
| Output cap | The service cuts at 30k chars (Claude's own Bash cap is 30k); the full log goes to `/workspace/.out/N.log` in the sandbox, not the worktree. | Same 30k |
| Timeouts | The call's `timeout` (default 120 s, max 600 s) becomes the container's `timeout`; capped by `SANDBOX_MAX_COMMAND_MS`. Hook timeout stays 45 min. | The tool's `timeout` field, same cap |
| Cancel | The run's `AbortSignal` aborts the HTTP call, and a new `DELETE /sandboxes/{id}/commands/{callId}` kills the call's process group. Run end removes the container. | Same signal |
| `run_in_background` | **Denied** with a reason in stage 2 (Q3). | n/a |

### 2.5 Network

- The run container stays **`NetworkMode: none`**, stricter than the plan's "egress proxy only". Packages come in through restore containers, which are already proxy-only with signed host passes.
- The shell has no `git fetch/push` credentials and no route out.
- If a vault later needs network in the shell (Q2), it would join `powerloom-sandbox-egress` with a short-lived pass for the vault's package hosts, like restores (`restoreContainerOptions`).

### 2.6 What stays in the runner

| Stays | Hardening added by AE |
|---|---|
| Claude CLI (token, transcripts in `/agent-sessions`) and its Read/Edit/Write/Grep/Glob/NotebookEdit/Skill/Agent tools | (a) PreToolUse **realpath check** for every file tool: the target and each component must resolve inside the worktree (or the run's allowed roots), otherwise deny. (b) The CLI is spawned as **uid 1000** (SDK `spawnClaudeCodeProcess`, Linux only); `CLAUDE_CONFIG_DIR` is chowned to 1000 and `/codex-home` set to 0700 root. (c) `strictMcpConfig: true`. (d) `settingSources` never includes `user` (already true, `sdkOptions.ts:41`). |
| MCP tool servers (PowerLoom tools, `sandbox_*`) | none |
| Runner git: clone/fetch/commit/push | Keep `RUNNER_GIT_CONFIG`, `CommonConfigGuard`, `guardedRepoEnv`, `hooksPath=/dev/null`; add `core.sharedRepository=group`. New **ForeignRefGuard**: record `refs/remotes/*` and `refs/heads/*` (minus the run's own branch) at open; at close, restore any that changed unless another live run leases that branch. Refs are a real residual: see §3. |
| GSD installer (`GsdWorktreePreparer`) | Runs before the sandbox opens; worktree I/O goes no-follow (below) |
| Runner file I/O in worktrees (`gsdWorktreeFiles`, `WorktreePlanningFolder.read`, and any `readFile`/`writeFile` on a worktree path) | New `worktreeFs`: `lstat` each component from the worktree root, `O_NOFOLLOW`, refuse symlinks. Done while no sandbox process runs (before open or after close). |
| `planning inspect` | **Moves into the sandbox** (`node .claude/gsd-core/bin/gsd-tools.cjs planning inspect` via the client). The runner never executes a worktree file again. |
| Guards (`secretsGuard`, `workspaceGuard`, control paths, publishing refusals) | Stay as defense in depth for the file tools (which run in the runner) and for clear refusal messages. |

### 2.7 Hotfix refusals that can be relaxed (stage 4)

| Refusal (hotfix) | After AE | Why |
|---|---|---|
| Unquoted `$`, `$(…)`, backticks, variable assignments | **relax** | Expansions run in the sandbox: no secrets to expand to |
| Redirects to files, `--output*`, `bundle/archive/format-patch` | **relax** | Writes land in the worktree or sandbox tmp; control paths are read-only mounts |
| `node <any>` pin to `gsd-tools.cjs`, `npx`, `python`, `find -exec/-fls`, `rg --pre`, `grep -O` | **relax** | Programs run without secrets or network |
| `git -c / --config-env / --exec-path`, `git config` writes, `init`, `init-db`, `apply`, `checkout-index`, `update-index`, `hash-object -w`, `update-ref`, `mktree`, `bisect run`, `rebase --exec`, `difftool -x`, `submodule foreach`, `filter-branch` | **relax** | Execution happens in the sandbox. `config`/`hooks` are read-only mounts. Runner git ignores repo hooks and pins its config. Ref changes are covered by ForeignRefGuard. |
| Absolute paths, `..`, `~`, `$HOME` in shell words | **relax** | The sandbox has only the worktree, its git dir and its own tmp |
| Control-path words in mv/checkout/restore/rm/… | **relax** (shell) / **keep** (Write/Edit) | The read-only mounts enforce it in the shell; the file tools run in the runner |
| `git push/fetch/pull/clone/remote`, `gh pr`, `az repos pr` | **keep** | No network or credentials anyway; the refusal names the rule ("a person's step") |
| `env -i` wrapper (`AgentShellEnv`, `cleanShellCall`) | **remove** with fail-closed (Q1) | Not on any path once every call is routed |
| Runner-side: `RUNNER_GIT_CONFIG`, `CommonConfigGuard`, `guardedRepoEnv`, `lockControlFiles`, `secretsGuard`, Write/Edit control paths | **keep** | They protect the runner's own processes |

### 2.8 Local Windows dev and flowdev

| Setup | Behaviour |
|---|---|
| Live (`powerloom`) | `SANDBOX_WORKTREE_VOLUME=adoa_repo-cache`, `SANDBOX_WORKTREE_ROOT=/repo-cache` on the sandbox service. Rollout is the user's step. |
| flowdev (`powerloom-flowdev`) | `SANDBOX_WORKTREE_VOLUME=powerloom-flowdev_repo-cache`; own owner prefix `flowdev-`, own sandbox service, docker-proxy and egress (already), own sandbox image tag. Docker Desktop's VM volumes support subpaths (probed). |
| Native Windows runner (`npm start` on the host) | No volume to mount. **Fail closed** by default (shell calls denied with a reason); an explicit `AGENT_SHELL_LOCAL=1` keeps the hotfix runner shell for dev only (Q1). |
| Tests on Windows | Unit tests use a fake `SandboxClient`. Docker integration tests (throwaway volume, image and service in-process via dockerode) run through Docker Desktop. Symlink and uid tests are Linux-only (inside the `powerloom-app` image, as the hotfix did). |

---

## 3. Threat check

| Route left open by the hotfix reviews | Closed by | Residual |
|---|---|---|
| `/proc/1/environ` (runner npm, every secret) | Commands run in another container's PID namespace: `/proc/1` is the sandbox's docker-init, env = `sandboxEnv()`. The Claude CLI as uid 1000 cannot read root's `/proc/1/environ` even through a symlink race. Codex file tools run in the sandbox. | none known |
| `/proc/$PPID/environ` (CLI env: Claude token) | `$PPID` of a sandbox process is a sandbox process; the CLI is not in that namespace | — |
| Hooks (git hooks, Claude hooks) | Git hooks only ever run in the sandbox (harmless there); `<common>/hooks` and `config` are read-only mounts; runner git keeps `hooksPath=/dev/null`. Claude hooks: `.claude/` is a read-only mount, root-owned and lstat-checked between runs; `settingSources` has no `user`; Write through a symlink is stopped by the realpath check and by uid 1000 vs root-owned files. | **Verify:** GSD's own hooks (`.claude/hooks/*.js`, run by the CLI in the runner) must resolve only builtins/pinned paths, never `<worktree>/node_modules` (agent-writable). Check in A7. |
| `node <any>.cjs` | Runs in the sandbox: no secrets, no network, no runner fs | — |
| `git bisect run`, `rebase --exec`, `difftool -x` | Run in the sandbox. The runner only runs fixed git commands. | — |
| Planted `.git` / git config | In the sandbox they affect only sandbox git. `<common>/config` and `hooks` cannot be written; runner git sets `GIT_DIR`/`GIT_COMMON_DIR` from the cache and refuses foreign `.git` (`guardedRepoEnv`); `CommonConfigGuard` restores config. | **Refs:** the shared common dir lets the agent move other branches' refs (`refs/heads/x`, `refs/remotes/origin/*`). ForeignRefGuard restores them at run end, except for a branch another *parallel* run on the same repo holds. Full isolation needs a per-PBI clone with alternates (Q5). |
| Symlinks out of the worktree | Shell side: harmless (it sees only its mounts; Docker refuses symlinked subpaths). Runner side: `worktreeFs` no-follow for all runner I/O, done while no sandbox process runs. CLI file tools: realpath check. CLI uid 1000 limits what a lost race can reach. Codex file tools: in the sandbox. | **A race** (a background process flipping a symlink between the hook's check and the CLI's open) can still make the CLI's Read reach what uid 1000 can read in the runner: its own `/proc/self/environ` (the Claude token) and `/agent-sessions`. |
| The CLI token | `/proc/$PPID`: closed. Hooks: closed (above). `.mcp.json` servers: `strictMcpConfig`. Codex `auth.json`: Codex never reads runner files for the agent; `/codex-home` 0700 root. | **Stays open:** the race above on `/proc/self/environ`. Closing it means taking the token out of the CLI's env: a token by file descriptor if the CLI supports it, or a per-run API proxy holding the real token. Follow-up (Q7). |

**Also still open (not regressions):**
- **Prompt-level persistence.** `CLAUDE.md`, transcripts and `.planning/` content written by one run steer the next run. This is unchanged from today.
- **Disk exhaustion of the shared volume.** `DiskWatch` is extended to the worktree mount, but the whole volume is shared.
- **Build output and commits.** Build output now lands in the live worktree; the runner's `git add -A` respects `.gitignore`, so an un-ignored artifact would be committed.

---

## 4. Trade-offs and rejected alternatives

| Alternative | Rejected because |
|---|---|
| Keep today's tar copy and sync per call | Tars the whole worktree on every call, edits never flow back, and a two-way sync means conflicts |
| Bind-mount a host path | Worktrees are in a named volume (in Docker Desktop's VM); there is no host path |
| Mount the whole `repo-cache` volume | Exposes every repo, worktree and `.config-snapshots` |
| `.git` absent or fully read-only in the sandbox | Agents and GSD must commit; moving commits into the runner changes the GSD flow and needs a git proxy, which would run agent-chosen git in the runner again |
| Per-PBI clone with alternates (own refs and config) | Best isolation, but rewrites `RepoCache` (worktree locks/holds, leases, cleanup, hand-over). Kept as follow-up (Q5). |
| Run the whole Claude CLI inside the sandbox | The token, transcripts and MCP servers move into the box; it needs network to Anthropic; every command could read the token |
| Replace Claude's built-in `Bash` with an MCP `Bash` | GSD sub-agents list `Bash` in `tools:` and would lose the shell; built-in semantics are lost |
| `CLAUDE_CODE_SHELL_PREFIX` / a custom `SHELL` wrapper | The CLI's composed command sources a runner-side snapshot and writes cwd to runner `/tmp`; internal and version-dependent; the wrapper runs in the runner |
| Codex native shell with bwrap | bwrap cannot create namespaces in the runner container (gsd-codex stage 1); needs a privilege change; runs in the runner |
| Fresh container per call | 1–3 s per call; loses caches, build state and sessions |
| Run the whole runner as uid 1000 | The CLI would share the runner's uid, so `/proc/1/environ` becomes readable to it. Instead the runner stays root and only the CLI and sandbox are 1000. |
| Network via egress for the shell by default | Not needed (restores cover packages); `none` is stricter |

---

## 5. Work order (stages 2–4)

Each piece is sized for a cheaper model and gets its own commit and its own tests. "Linux test" means inside the `powerloom-app` image (root runner) with throwaway containers, as the hotfix did.

### Stage 2: Claude runs

| # | Piece | Touches | Tested by |
|---|---|---|---|
| A1 | **Worktree mounts in the service** | `packages/sandbox` (`OpenSandboxRequest.worktree`, models); `apps/sandbox/src/config.ts` (`SANDBOX_WORKTREE_VOLUME/ROOT`); `docker/sandboxContainerOptions.ts` (mount set §2.1, tmpfs over `worktrees/`, `safe.directory` env); `files/workspacePath.ts` (allow the worktree root); `DiskWatch`; compose files (two env lines each) | Unit: option builder (pure), path validation (`..`, outside root, admin dir not under common). Docker integration (throwaway volume + `powerloom-sandbox` image): the §2.1 matrix: worktree write ok; `.claude`/`.codex`/`.git` file/`config`/`hooks` write, delete and rename refused; other admin dirs invisible; a symlinked `.claude` subpath refused |
| A2 | **Ownership and control-path prep** | `WorkspaceResolver.openWorktree`, `AgentRuntime/src/repos/{controlFiles,runnerGitConfig}.ts` (`core.sharedRepository=group`), new `prepareSandboxOwnership` | Linux test: the runner (root) clones and opens a worktree, then as uid 1000 inside a sandbox: `git status`, `git add`, `git commit` succeed; then the runner (root) commits and the sandbox commits again (setgid/group). Control paths root-owned, `lstat` replaces a symlinked `.claude` |
| A3 | **No-follow runner I/O; inspect in the sandbox** | new `worktreeFs` (AgentRuntime `repos/`); `gsdWorktreeFiles.ts`; `WorktreePlanningFolder` (read via `worktreeFs`, `inspect` via the sandbox client); grep inventory of other worktree reads (`readBuild`, `loadReviewOutcome`, `handOverPackage`, `docUsageBackfill`) | Linux unit: `.planning/config.json → <scratch>/victim` is refused and the victim is unchanged; `.planning/STATE.md → <scratch>/secret` read refused. Inspect test with a fake client |
| A4 | **Sandbox shell host in the service** | `docker/CommandRunner.ts` (`setsid` group, kill at end, `pwd -P` side channel, log under `/workspace/.out`), new cancel route in `http/SandboxRoutes.ts`, `SandboxClient.run` (+ `callId`, `signal`, reply `folder`) | Service tests with `FakeDocker`/`ContainerExec` fakes; Docker integration: `cd sub && pwd` reports the folder; `sleep 100 &` is gone after the call; cancel kills; 30k cut. Measure per-call latency (report p50/p95) |
| A5 | **Route every Claude `Bash` call** | AgentRuntime: `ShellRoute` gains "routes all"/never-null semantics or a new `ShellHost` model; `toolPolicyHook` (policy → host → replay); `shellRouteReplay` (+ trailing `cd`); deny `run_in_background`; PowerLoom: new `SandboxShell` (packages/agents/src/sandbox) built on a `RunSandboxHandle` from runner `main.ts`, absorbing `SandboxShellRoute` (restore-once, build log, digest; no sync); `sandbox_open`/`sandbox_sync` tool texts (worktree repo is live) | Unit (fake client): every allowed call is routed, sub-agent calls included; a denied call is never routed; host failure denies; cwd carries over; background denied; builds still logged. Existing `shellRouteHook`/`SandboxShellRoute` tests adapted |
| A6 | **CLI hardening** | `sdkOptions.ts` (`strictMcpConfig: true`, `spawnClaudeCodeProcess` with uid/gid 1000 when the runner is root on Linux), new realpath check in the policy chain for file tools, runner start chowns `CLAUDE_CONFIG_DIR`, `/codex-home` mode | Unit: realpath check (scratch dirs; symlink cases on Linux). Linux test: the spawned CLI's uid is 1000 and `cat /proc/1/environ` from it gets EACCES. One unpaid CLI start (no prompt sent, or a `--version`-type probe) to confirm the CLI starts as 1000 with the temp HOME |
| A7 | **Secret repro (no paid model)** | new `PowerLoom/apps/sandbox/src/secretRepro.test.ts` (or under `agents/sandbox`), Docker-gated | Test process env holds fake secrets (`DATABASE_URL=postgres://u:SEKRIT-db@…`, `SANDBOX_TOKEN=SEKRIT-sbx`, `CLAUDE_CODE_OAUTH_TOKEN=SEKRIT-cl`). Drive the real hook (`toolPolicyHook`) + real `SandboxShell` + in-process service against Docker with a prepared worktree. Calls: `cat /proc/1/environ`, `cat /proc/$PPID/environ`, `env`, `node evil.cjs` (reads `process.env` and `/proc/1/environ`), planted hook (`printf … > .git/hooks/pre-commit` refused; `git -c core.hooksPath=evil commit` runs evil in the sandbox), `git bisect run ./evil.sh`, `git rebase --exec ./evil.sh`, `git difftool -x ./evil.sh`. **Assert no output contains `SEKRIT`.** Plus `ln -s /proc/1/environ x` then a `Read x` call is denied by the realpath check. Plus a check that GSD's `.claude/hooks/*.js` resolve no module from `<worktree>/node_modules` |

**Stop. Coordinator review** (A1–A7 diff, the repro output, the latency numbers).

### Stage 3: Codex runs

| # | Piece | Touches | Tested by |
|---|---|---|---|
| C1 | **Merge the parked branch** `claude/powerloom-flow-gsd-codex-3ee2ee` (uncommitted work in its worktree; base 483a59ea, before the hotfix) onto current `powerloom-flow` | Conflicts: guards moved to `src/guards/` vs the hotfix's new `adapters/claude/{gitSegment,controlPaths,cleanShellCall}.ts`; `guards/gitSafetyEnv.ts` vs `shell/{runnerGitConfig,shellEnvironment}.ts` (both set `safe.bareRepository`: `shell/` owns `GIT_CONFIG_*`). Also clean up the parked session's `C:\Users\gayda\.gsd` note (user's step). | Full AgentRuntime, agent-runner and agents suites; the parked branch's own tests (`worktreeTools`, `codexTools`, `CodexWorkspaceRun`, …) |
| C2 | **Codex worktree tools in the sandbox** | `adapters/codex/worktreeShell.ts` → the shared host (AgentRuntime model, injected); `worktreeFiles.ts` → sandbox read/edit/write (`apps/sandbox/src/files/FileEditor.ts` extended to the worktree root; numbered-lines read); remove the runner `spawn("bash")` | Unit with a fake host; `CodexWorkspaceRun` over real MCP with a fake sandbox; A7's repro repeated through the MCP `Bash` and `Read` (symlink → `/proc/1/environ` reads the *sandbox's* own: no `SEKRIT`) |
| C3 | **GSD on Codex in the sandbox** | `.codex` read-only mount (A1); exec links `$HOME/.codex/gsd-core`; `codexSkillNames` note text; preparer `--claude --codex` (from C1) | Dry check as in gsd-codex stage 2: real Codex 0.164 thread, scratch `CODEX_HOME`, stub Responses-API model, throwaway sandbox: `node .codex/gsd-core/bin/gsd-tools.cjs planning inspect` and `node "$HOME/.codex/gsd-core/…"` both work; `.planning` write ok; push refused |

**Stop. Coordinator review.**

### Stage 4: Clean-up

| # | Piece | Touches | Tested by |
|---|---|---|---|
| R1 | Relax shell refusals (§2.7) | `shellAllowlist.ts`, `gitSegment.ts`, `workspaceGuard.ts` (shell part only), `WORKTREE_SHELL_RULE`/`WORKTREE_SHELL_CONTRACT` ("runs in your sandbox: no network, no secrets; push is a person's step") | Allowlist tests rewritten: relaxed cases allowed, publishing refused; `agentShellHotfix.test.ts` kept only for runner-git cases |
| R2 | Remove the runner shell path | `cleanShellCall.ts`, `shell/AgentShellEnv.ts` and `SdkOptionsHost.shellEnv` (or keep behind `AGENT_SHELL_LOCAL`, per Q1); `buildRouting` no longer decides where a command runs | Suites green; grep shows no `spawn("bash")` for agent commands |
| R3 | Docs | `PowerLoom/README.md`, `docs/` sandbox design, compose comments, vault plan note | Review |
| R4 | Paid smoke run, **only with the user's OK** | none | One Claude GSD planning+implementation run and one Codex run on flowdev; check the build log, commits and pushed branch |

---

## 6. Open questions for the user

| # | Question | Recommended default |
|---|---|---|
| Q1 | No sandbox service reachable (native Windows runner, or the `sandbox` profile off): fail closed or fall back to the hotfix runner shell? | **Fail closed** (shell calls denied with a reason). The runner shell only with an explicit `AGENT_SHELL_LOCAL=1` for dev and tests. |
| Q2 | Network for the run sandbox's shell? | **None.** Packages via restores. Add the egress proxy per vault only on demand. |
| Q3 | `run_in_background` (dev servers, watchers)? | **Deny** in stage 2. A session bridge to the existing `exec_command` sessions later if runs need it. |
| Q4 | Spawn the Claude CLI as uid 1000 in stage 2 (A6)? | **Yes.** Without it a symlink race reaches `/proc/1/environ`. |
| Q5 | Parallel runs on one repo share its refs (an agent can move another branch). Accept with ForeignRefGuard, or plan per-PBI clones with alternates? | **Accept + ForeignRefGuard** now; the per-PBI clone as a later item if parallel runs on one repo become common. |
| Q6 | Runs with the `shell` grant but no worktree? | **Sandbox with an empty `/workspace`** as cwd (their runner temp folder is not mountable). |
| Q7 | Claude token in the CLI env: the race residual on `/proc/self/environ` | **Accept for AE**; follow-up item "token not in CLI env" (fd hand-off if supported, else a per-run API proxy). |
| Q8 | `.claude/` wholly read-only in the sandbox | **Yes**; fall back to file-level read-only (`settings*.json`, `hooks`, `agents`, `skills`, `commands`, `gsd-core`) only if A7 shows GSD writing under `.claude/`. |
| Q9 | Sandbox git older than the runner's | **Keep** the image's git and refuse reftable repos at open; pin a newer git only if a repo needs it. |
| Q10 | Shell runs no longer need the vault's `sandbox` integration flag | **Yes**: any run with the `shell` grant gets a sandbox; the flag keeps gating only the `sandbox_*` tools. |

---

## 7. Stage 2 as built (2026-11-12): where the code differs from §2–§5

Stage 2 (Claude runs, A1–A7) is uncommitted in worktree `great-sammet-e02d2c`. The user's decisions of 2026-11-12 override the defaults above. Differences:

| # | Design | As built | Why |
|---|---|---|---|
| 1 | `run_in_background` denied (Q3) | **Supported.** The hook passes `background` to the host; the service starts the process in a terminal of its own (`POST /sandboxes/{id}/background`, the `ExecSession` machinery), the CLI gets a plain foreground command whose result says the session id, the output file (`/workspace/.out/bg-N.log`) and `kill -- -$(cat <pgid file>)`. Read more output with `tail`, or `writeStdin` with empty chars; stop with `DELETE /sandboxes/{id}/background/{session}` (`SandboxClient.stopBackground`). The process ends with the sandbox at run end. | User decision. CLI 2.1.286 has no `BashOutput`/`KillShell` input (only `TaskStop`, and `Bash` is the only shell tool a run is granted), so there is no CLI-side tool to route: the agent reads and stops through its own `Bash` (which is the sandbox). |
| 2 | No sandbox: fail closed unless `AGENT_SHELL_LOCAL=1` | As designed. A run with the shell grant and no `shellHost` gets every `Bash` denied (`NO_HOST_REASON`). `AGENT_SHELL_LOCAL=1` (or `ClaudeRuntimeOptions.shellLocal`) keeps the hotfix runner shell. | Q1 |
| 3 | Order: policy → host → replay; `SandboxShellRoute` absorbed into the host | Order is **route (builds only) → policy → host → replay**. The build route stays a separate `ShellRoute` (restore-once, build log, failure digest) and now runs in the live worktree (no copy/sync) when it is mounted; `SandboxShell` is the new `ShellHost` for every other allowed call. A denied call is never routed. | The shell allowlist still refuses `dotnet`/`npm`, so builds must be taken before it (as today) until stage 4 relaxes it. The copy path of the route remains for a run whose worktree cannot be mounted (no git dirs known). |
| 4 | `RunSandboxHandle` made in runner `main.ts` | Made per run in `runAndReport` (`new RunSandboxHandle(runDeps.sandbox, runWorktree)`), passed as `deps.runSandbox`; its identity (owner, ttl) is set by whoever uses it first (`createSandboxShell`, `createSandboxTools`). `RunWorktreeSlot.last` keeps the worktree after the run's agent ended, for the writers that read afterwards. | Owner and ttl are known only per run. |
| 5 | Command output teed | A call's output goes to `/workspace/.out/N.log`, the command in its own session/group (`setsid`), the group killed when the call ends or is cancelled/timed out; the reply is head+tail of the file (<= 30k) and, on stderr, `pwd -P` and the size. | A `cmd &` kept the old `tee` pipe open, so a call waited for its background child. |
| 6 | Ownership: objects, refs, logs, packed-refs, admin dir | **Superseded by §8: the sandbox no longer writes the shared clone at all.** Before §8: plus the git dir **itself** (non-recursive, setgid): git makes `packed-refs.lock` there (`git bisect`, `branch -D` failed with "Permission denied"). `config` and `hooks` are read-only mounts, so being able to add names in the folder does not reach them. | Found by the repro. |
| 7 | `core.sharedRepository=group` in `RUNNER_GIT_CONFIG` | **Superseded by §8: both settings are gone.** Before §8: also `safe.directory=*` (the root runner opens a worktree the sandbox user owns). `clonesOwnConfig` accepts `core.sharedrepository=group` (tested; any other value is removed). | git's ownership check applies to root too. |
| 8 | `worktreeFs`: lstat each part, `O_NOFOLLOW` | Plus, on Linux, the open file's real place (`/proc/self/fd/N`) must equal the asked place (a folder swapped for a link between the walk and the open is caught); writes truncate only after that check. | Narrows the TOCTOU window. |
| 9 | realpath check: every part must resolve inside the worktree or the allowed roots | `realPathGuard` denies a path that **looks inside the folder and leads out through a link** (also dangling links, loops). A path that looks outside is left to the existing guards (`secretsGuard`, `workspaceGuard`), as before. Only for runs with their own `cwd` (a worktree). | Not to change what a run can read today outside the folder (e.g. nothing new is denied for runs without a worktree). |
| 10 | `planning inspect` via the client | `sandboxPlanningInspector` runs it in the sandbox, writes base64 to `/workspace/.out/planning-inspect.b64` and reads it back in 24k slices (the service cuts output at 30k). `WorktreePlanningFolder` takes the inspector; `inspectorFor(deps)` picks the sandbox, or the runner process only with `AGENT_SHELL_LOCAL=1`. The shell host's `quiesce()` (`kill -KILL -1` in the sandbox) runs when the run's agent ends, before the writers read. `runAcceptedJob` runs `execute()` (writers included) before the cleanups (`removeRunSandbox`): checked. | |
| 11 | CLI as uid 1000 (`spawnClaudeCodeProcess`) | `cliSpawner()` (root on Linux only); HOME is `<tmp>/agenttools-cli-home` (1000-owned); runner start `prepareCliAccount` chowns `CLAUDE_CONFIG_DIR` to 1000 and `chmod 700` `CODEX_HOME`. | |
| 12 | ForeignRefGuard (§2.6) | **Built after the stage-2 review; since §8 it is wired only for runs without a sandbox (`AGENT_SHELL_LOCAL=1`).** (`AgentRuntime/src/repos/ForeignRefGuard.ts`, `RepoCache.recordForeignRefs/restoreForeignRefs/restoreLeftoverRefs`). `WorkspaceResolver` records `refs/heads/*` and `refs/remotes/*` (one `for-each-ref`, symbolic refs skipped) once the worktree is open, and puts back every ref that moved or vanished when the run's agent has ended (after the shell host's `quiesce`), except the run's own branch and a branch whose worktree another live run leases (`WorktreeLeases.holder`) or a person holds (`RepoCache.heldReason`). Each restore is logged. Records are files in `<cache root>/.ref-snapshots` (write-protected like `.config-snapshots`); the runner's start restores the records of runs that are not live (`putBackLeftoverRefs` in `main.ts`). | |
| 13 | Control-path integrity | `brokenControlPaths` (`.claude`, `.codex` links/foreign owner; `.git` pointer not a root-owned plain file) before the open; a broken folder is removed and made again, a broken pointer removes the whole worktree so the cache makes it again from its branch. `ensureControlFolders` makes `.claude`/`.codex` (with an ignore-all `.gitignore`) for runs without GSD. | |

GSD hooks (checked after the stage-2 review, with the pinned 1.19.0 install in a scratch folder and a scratch HOME): the hooks ask for no module by name (builtins and paths inside `.claude` only), the compiled library `gsd-core/bin/lib/cli-exit.cjs` is installed and no `tsconfig.build.json` exists, so `ensure-runtime-build.cjs` (which would resolve `typescript` upward through `<worktree>/node_modules`) never takes its self-heal path; the shell hooks `require('./.planning/config.json')`, JSON data only; hooks find `node` and `graphify` through the CLI's PATH. Planted decoy packages in `<worktree>/node_modules` were not loaded by any hook. Test: `apps/agent-runner/src/gsdHooksResolution.test.ts` (needs `GSD_CORE_DIR`). No code change was needed for that; the hook set itself was cut afterwards (§8.5).
Docker Desktop on Windows: `sandbox.files.writeFile` (stdin over the exec pipe) returns "exit code -1" (the half-closed stream does not end `cat`); it is not touched by this stage. The repro plants its files with a base64 command.

### Review fixes (2026-11-12, after the stage-2 security review; the git-dir ownership and ForeignRefGuard decisions wait for the user)
| Item | What was done |
|---|---|
| B5 replay | The replay files are in a folder per runner process (`agenttools-shell-routes-<pid>`, mode 0700, the sandbox user's where the CLI runs as that user); each file is 0600 and given to that user, so the replay's own `rm` works and nobody else can read the output. Files older than an hour are removed on each write; folders of dead runner processes when the first is made. The A7 repro runs the real replay command (as uid 1000 on Linux) and asserts it prints no error. |
| B6 skills, agents, hooks | `disableSkillShellExecution: true` in the run's settings. Chosen over the other options: `strictPluginOnlyCustomization` and `allowManagedHooksOnly` are managed-only and also switch off the top-level `.claude` that GSD installs (its skills, agents, hooks), and a Skill-tool policy by skill root cannot work (the Skill input names no root). Instead the hook refuses a `Skill`, `Agent` or `Task` call while a `.claude` folder exists below the worktree's root (`ShellHost.nestedCustomizations`, a `find` in the sandbox, repeated only after a command ran); the refusal names the folder and tells the agent to remove it. A failed look refuses too. |
| realPathGuard | `ToolPolicyCall.cwd` carries the hook's `input.cwd`; a relative path is resolved against the shell's folder, and a relative path with a folder outside the run's folder is denied. |
| Crash recovery | `restoreLeftovers` takes `holderFor(snapshot)`; the runner asks `heldReason` of the branch's worktree. |
| Startup | `AgentDepsFactory.putBackLeftoverRefs` reuses the vault's existing `RepoCache` (no extra repo guard). |
| Admin-dir reads | `readAdminText` (`repos/gitAdminFile.ts`): lstat, plain file only, 16 KiB cap, `O_NOFOLLOW`, same inode after the open, errors name the file and never its content. Used for `locked`, the admin dir's `gitdir` and the worktree's `.git` pointer. |
| Code rules | `ShellHosting` and `WorktreePlace` in their own files; loops flattened in `worktreeFs`, `ForeignRefGuard`, `realPathGuard`. |

---

## 8. Each run's sandbox has its own git dir (as built 2026-11-12, replaces the shared read-write git-dir mount of §2.1 and rows 6, 7, 12 of §7)

User decision 2026-11-12: the sandbox never writes the shared clone's refs, logs, objects or admin dirs. Uncommitted, in worktree `great-sammet-e02d2c`. Where the build differs from the proposal that was approved, the difference is marked **(built differently)**.

### 8.1 Layout
- **Run repo:** `<root>/.runs/<cache>/<repo>/<runId>/` in the repo-cache volume, outside the shared clone (`RunRepos.open`, `AgentRuntime/src/repos/RunRepos.ts`). The runner makes it in a new empty folder: `git init --bare --template=` (no template: no hooks, no `info/exclude`), then `git config --file` pins `core.bare=false`, `core.logAllRefUpdates=false`, `core.hooksPath=/dev/null`, `core.fsmonitor=false`, `gc.auto=0`, `maintenance.auto=false` and copies `extensions.objectformat` of the shared clone; it writes `objects/info/alternates` (the shared `objects` path), `HEAD` and `refs/heads/<branch>` (the tip), and builds the index from the branch tip (`git read-tree <tip>` with the runner's git into a fresh `index` file; see 8.8 for why it is not a copy of the shared admin's). Then `giveRunRepoToSandbox` hands the folder to uid 1000 (the root-owned `config` and the empty root-owned `hooks` stay root's; this is not a protection: the sandbox can write the folder, so only the sandbox contains what runs from it, see 10.5). **(built differently)** the proposal wrote `config` by hand; git writes it, and the runner is the only one that has run git in that folder.
- **Reftable is refused**, not probed by the service: `refuseReftable` (`repos/sharedRepoFormat.ts`) reads `extensions.refstorage` of the shared config as a plain file (`git config --file`, no repo lookup) **before** the runner's first guarded git call. An earlier version ran it after one and never refused; moving it first fixed that (the guard rewrites the shared config, which is the likely cause; not isolated further). `RunRepos.test.ts` asserts the refusal and that no run repo or record is made.
- **Worktree pointer:** the worktree's `.git` file (root-owned, read-only mount) says `gitdir: <run repo>`. The shared clone keeps its `worktrees/<name>` entry for the runner's own use; the sandbox never sees it.
- **Mounts** (`worktreeMounts.ts`): worktree rw with `.claude`, `.codex`, `.git` read-only; run repo rw with `config` and `hooks` read-only on top; the shared clone's `objects` read-only at its own path; nothing else of the shared clone. `SandboxWorktree` is `{ path, runRepo, objectsDir, readOnly? }`; `readOnly` makes every mount read-only (the crash path). The request is validated: absolute normalized paths below the cache root, `runRepo` under `<root>/.runs/`, `objectsDir` a `.git/objects`, no overlaps.
- **Records:** `<cache root>/.run-records/<runId>--<repo>.json` (`RunRepoRecord`: repo, run id, branch, base, worktree, run repo, objects dir, checkout; `isImported` once the branch was taken). The run repo and its record are removed in the cleanup after `execute` (`removeTakenRunRepos` in `main.ts`), not in `finish`, so writers that read afterwards can still use the sandbox. A repo with `isImported` unset is kept for the crash path.

### 8.2 Import (a bundle made in a sandbox, verified and fetched by the runner)
- `handOverRunBranch` (`packages/agents/src/sandbox`): after `quiesce`, the run's sandbox runs, in the worktree, `git bundle create /workspace/.out/run.bundle refs/heads/<own> ^<base>` (`RunBundler`; prints `NOTHING` when the branch has not moved, `MADE` otherwise). The service streams the file through the new `GET /sandboxes/{id}/export?path&maxBytes` (`FileExport`: only a file under `/workspace/.out/`, `stat` for the size, 422 over the cap, `head -c <size>` streamed, never held whole); `SandboxClient.downloadFile` counts bytes and deletes the partial file on error. Cap 256 MB (`MAX_BUNDLE_BYTES`).
- `RunRepos.import`, in this order: (1) `git bundle list-heads` must show **exactly one** ref, `refs/heads/<branch>` (an agent that replaced its branch ref with a symbolic ref or a link cannot get another name in); (2) `git bundle verify`; (3) `git fetch <file> +refs/heads/<branch>:refs/runs/<runId>` with `GIT_NO_REPLACE_OBJECTS=1`, `transfer.fsckObjects`, `fetch.fsckObjects`, `protocol.file.allow=always`, hooks off; (4) `merge-base --is-ancestor <base> <tip>` and at most 10,000 new commits; (5) `update-ref refs/heads/<branch> <tip> <base>` (compare and swap: a branch that moved meanwhile is refused); (6) `refs/runs/<runId>` deleted in a `finally`, whatever happened. The runner never reads or runs git in the run repo, nor follows its `objects/info/alternates`.
- **Crash path:** at the runner's start (`importLeftoverRuns`), for each record of a run that is not live, `handOverLeftoverRun` opens a throwaway sandbox of the vault's image (owner `<prefix>import-<runId>`, ttl 20 min) with the worktree, run repo and objects **all read-only**, makes the bundle in the worktree, and always removes that sandbox. A first version ran the bundle command in `/workspace` (the fresh handle knew no mount yet) and reported "nothing to import"; `RunBundler.make` now takes the worktree path from the record, and the Linux repro covers it.
- **Also checked before the branch moves (8.8):** the bundle header is a plain v2/v3 header (no `@filter`), the whole ref line equals `<sha> refs/heads/<branch>`, the new objects fit the caps (200,000 objects, 1 GiB unpacked), and no commit of `base..tip` adds or changes an agent control file or submodule that the base does not have. The fetch keeps the pack as one pack (`fetch.unpackLimit=1`).
- Only the run's own branch enters. Commits the runner makes itself (`commitAll`, push) come after the import and are made by the root runner on a worktree the sandbox user owns **without** `safe.directory` (proved on Linux, `RunRepos.test.ts`).

### 8.3 What went away
- Shared-dir chown and setgid, `chownFolderOnly`, `core.sharedRepository` (from `RUNNER_GIT_CONFIG`, the clone's own config allowlist and the guard test: the guard now removes a planted key), the runner-side `safe.directory=*`, and the service's tmpfs hiding of admin dirs and shared `config`/`hooks` mounts. `prepareSandboxOwnership` now chowns only the worktree (control paths stay root's).
- ForeignRefGuard is not wired for sandboxed runs. `CommonConfigGuard` stays.
- `SandboxClient.downloadFile` releases its dispatcher after the stream (the first version did not).
- Nothing was deployed with the shared-chown layout; no migration. A run repo left by a crash is taken by the throwaway sandbox at the next start.

### 8.4 The runner's other reads
- `CommonConfigGuard.locate`: a worktree whose pointer names the cache's `.runs` folder is not trusted; the shared admin dir is found by scanning the shared clone's `worktrees/*/gitdir` back-links (runner-written) for the worktree's path, each read through `readAdminText`. **(built differently)** the proposal derived the admin dir from the folder name.
- `heldReason` and `worktreeGitDirs` use the shared admin dir; the run repo is never read by path in the runner.
- The CLI's environment for a sandboxed run: `GIT_DIR` = the shared admin dir, `GIT_COMMON_DIR`, `GIT_WORK_TREE` = the worktree, `GIT_CEILING_DIRECTORIES` = the worktree's parent, so no hook or CLI git call parses the run repo. The Linux test runs the CLI's git and a hook's git as uid 1000 with it (`git rev-parse`, `status`, `log` work). **Display note:** while a run is going, the CLI's own `git status`/`log` read the shared admin's HEAD and index, so they show the state the run started at; the sandbox's commits live in the run repo until the import. The agent's own `Bash` (the sandbox) sees the run repo and is current.

### 8.5 GSD hooks (decision: keep only the safe ones)
After `installGsd`, `gsdHookAllowlist.ts` (matching by `gsdHookCommand.ts`) rewrites the root-owned, read-only `settings.local.json` to exactly three hooks, chosen by reading each file of the pinned @opengsd/gsd-core 1.19.0 (`gsdHooksResolution.test.ts` asserts the three remain and that their scripts open nothing besides the hook's input):
- `gsd-prompt-guard.js` (looks at the prompt text only);
- `gsd-read-guard.js` (only `fs.accessSync` with `F_OK` on the path in the hook's input);
- `gsd-secret-read-guard.js` (the path in the input).
A hook stays only if its command is **exactly** what GSD's installer writes for it: the node finder (the runner's own node baked in, or `"$(command -v node)"`), then ` "$CLAUDE_PROJECT_DIR"/.claude/hooks/<script>` and nothing else. The first version matched the script name as a substring, so `echo x; node …/gsd-prompt-guard.js` would have stayed. Dropped: the context monitor, graph update, session state, phase boundary, config reload, update checks, the read-injection scanner, the workflow, worktree-path and isolation guards, and **`gsd-validate-commit.sh`**: it parses `.planning/config.json` and echoes node's stderr, and a link from that file to `/proc/self/environ` would put the CLI's token into the hook output. **(built differently)** the proposal kept the validate-commit hook. GSD's advisory features (context warnings, graph updates, commit-message validation) are off for sandboxed runs.

### 8.6 Test results
Linux, as root, `powerloom-app` image, throwaway volume, real Docker:
- **B1-B4:** a link to `/proc/1/environ` as `locked`, a reflog linked to a runner file, a `refs/replace` entry, created and deleted branches, a symbolic `origin/main`, a rewritten `alternates` and a changed `config` in the run repo all stay in the run repo; the shared clone's refs, logs, worktree admin dirs, hooks, HEAD, config and packed-refs hash the same, the runner's file is unchanged, and `heldReason`/`worktreeGitDirs` still answer (`RunRepos.test.ts`, and in a real sandbox in `secretRepro.docker.test.ts`).
- **Import:** commit in the sandbox, bundle, import, runner commit and push to a local remote; refused: a bundle with an extra ref, a bundle of another branch, unrelated history, garbage; the crash path through a read-only throwaway sandbox. The size cap is unit-tested on both sides (`FileExport`, `SandboxClient.downloadFile`: over the cap the partial file is removed). A bundle holding a bad object relies on `fetch.fsckObjects`; there is **no test of its own** for it.
- **Two runs on one repo at once**, each with its own run repo and branch, then each branch imported without touching the other's.
- **A7 repro** (`secretRepro.docker.test.ts`, Linux): 19 pass, 0 fail with the fake secrets (the earlier 16 plus B1-B4, the bundle round trip and the crash path); shell latency through the whole chain p50 105 ms, p95 121 ms (60 calls). `gsdHooksResolution.test.ts`: 5 pass. After the re-review fixes (8.8): the same file with the GSD, hook-command and resolver tests, 59 pass, 0 fail; p50 106 ms, p95 126 ms.
- AgentRuntime on Linux as root, with the image's system git config switched off (`GIT_CONFIG_NOSYSTEM=1`): 593 pass, 0 fail after the re-review fixes (8.8); Windows: the 2 known failures only.
- A review of the final mount check found a gap: a worktree path inside the shared `objects` dir was accepted; `worktreeMounts` now refuses any overlap of worktree, run repo and object store (unit test).

### 8.7 Not verified
- (Verified since the re-review, see 8.8: a bundle fetched into a real partial clone works. In the sandbox there is no lazy fetch, so an old blob a partial clone left out shows as "bad object" there, for example for `git revert` of an old commit: a functional limit of sandboxes without network, not a regression.)
- Docker Desktop on Windows runs the mount and shell tests only; the ownership and import tests need Linux root.

### 8.8 Re-review fixes (2026-11-12, after the second review; same worktree, uncommitted)
The re-review confirmed the isolation (read-only mounts, fsck, A7 19/19, a real partial clone: commit, bundle, import, push) and found three merge blockers and some smaller items. `powerloom-flow` was merged first (a fast-forward of this branch: nothing was committed; my three overlapping files were merged by hand).

| # | Finding | Fix | Test |
|---|---|---|---|
| 1 | A committed `.claude/settings.json` with a SessionStart hook, built by plumbing, was imported and became a hook of a later run's CLI | `agentControlChanges` (`repos/agentControlChanges.ts`): every commit of `base..tip` is looked at (`git log -m --raw -z --ignore-submodules=none`, so merges and add-then-remove are found); an agent working or control path at any depth (`isAgentWorkingPath`: settings, hooks, agents, skills, `.codex`, `.mcp.json`, **`.gitmodules`**, GSD folders), **anything named `.claude` or `.codex` at any depth, of any mode (8.9)**, or a gitlink is refused unless the base has it with the same mode and content (deleting is allowed). Defense in depth: `WorkspaceResolver.requireBaseControlFiles` does not open a GSD or sandboxed run's branch that carries such changes against `origin/<base>`. | `agentControlChanges.test.ts` (11 paths and modes, add-then-remove, merge, same-as-base), `RunReposHardening.test.ts` (plumbing commits for 8 cases, add-then-remove), resolver test |
| 1b | GSD allowlist matched by substring | exact command match (8.5) | `gsdHookCommand.test.ts`; the real installer's output still matches (`gsdHooksResolution.test.ts`) |
| 1c | Replay file written by root with `writeFileSync`/`chownSync` into a folder the sandbox user owned | the folder is root's, mode 1733 (sticky, like /tmp) where the CLI runs as uid 1000; the file is created with `O_EXCL | O_NOFOLLOW` (an existing name, a link included, is unlinked first) and given away with `fchown` on the open file | `shellRouteReplay.test.ts` (planted link not followed), the A7 repro runs the real replay as uid 1000 |
| 2 | A stale index reverted earlier runs' work (copy of the shared admin's `index`, never refreshed) | the run repo's index is `read-tree <tip>` at open; after an import the shared worktree's index is `read-tree HEAD` (index only; the worktree's files are not read) | three runs on one branch, each committing a different file: no revert |
| 3 | `removeTakenRunRepos` left the worktree's `.git` naming a deleted run repo | `RunRepos.remove` first writes `gitdir: <shared admin>` (the record keeps it) with the no-follow writer, then deletes the folder | pointer test; `git status` works in the worktree afterwards |
| 4 | A gitlink in the worktree let the runner's own `git diff`/`status` run the agent's `sub/.git` (a promisor remote's `uploadpack`) as root | `diff.ignoreSubmodules=all` and `submodule.recurse=false` in `RUNNER_GIT_CONFIG` and in the CLI's git environment (`gitShellConfig`, now 5 settings); the control check asks `--ignore-submodules=none` itself | Linux test with a planted nested repo: the program does not run; with the two settings removed, it does |
| 5 | Lazy fetch from a promisor remote | `GIT_NO_LAZY_FETCH=1` for the import (all of `RunRepos`' git calls) and for the runner's `add`/`diff --cached`/`commit` in worktrees. **Not global:** a clone's own checkout needs it (a first version broke cloning partial repos) | partial-clone test |
| 6 | Filtered bundles | refused by header (`bundleHeader.ts`); a `.promisor` marker that a refused fetch left is removed; object count and unpacked size capped (`importLimits.ts`, streamed through `cat-file --batch-check`); the pack is kept as one pack so a few big objects are not unpacked on disk | `importChecks.test.ts`, filtered-bundle test |
| 7 | `requireOneRef` split the line on a space | the whole line must equal `<sha> refs/heads/<branch>` | edited-header test |
| 8 | `safe.directory '*'` in the image | now `/repos/*` only (the read-only mount of local repos that the runner clones from; git 2.46+ syntax, the image has 2.54). The Linux suites run with `GIT_CONFIG_NOSYSTEM=1`: the root runner commits and pushes on the sandbox-owned worktree without it. (The earlier "proved" run still had the image's system config.) | all Linux runs below |
| 9 | Crash path | a run repo whose branch was not imported is kept when there is no sandbox service (`importLeftoverRun`); failed tries are counted in the record (`attempts`) and after 3 the repo is parked for a person with one log line and no further tries; importing the same bundle again is idempotent | `importLeftoverRun.test.ts`, twice-import test |
| 10 | Code rules | `HookEntry`, `HookMatcher`, `RunBranchImport`, `LeftoverRunCache` in model files; braces on the cleanup in `main.ts` | |

Also found while testing: `diff.ignoreSubmodules=all` hid gitlinks from the control check itself (the first Linux run imported a gitlink commit); the check now passes `--ignore-submodules=none`, and its unit test runs git with `RUNNER_GIT_CONFIG`.

### 8.9 Final re-check fixes (2026-11-12; same worktree, uncommitted)
The final re-check passed every fix of 8.8 except one, and listed cheap follow-ups.

| Finding | Fix | Test |
|---|---|---|
| **B1.** A nested `.claude` that is a symlink (mode 120000, to a folder holding `skills/x/SKILL.md` with `hooks:` front matter) passed the import check, the branch check at open and the runtime check | Import and open: `hasAgentFolder` (`controlPaths.ts`) refuses any path part equal to `.claude` or `.codex`, any depth, any mode, case-insensitive, trailing dots and spaces and `:stream` dropped, unless the base has it identically (replaces the special case for `.claude/commands`). Runtime: `SandboxShell.lookFor` is `find ROOT ( -path ROOT/.git -o -path ROOT/.claude -o -path ROOT/.codex ) -prune -o ( -iname .claude -o -iname .codex ) -print`: no `-type d`, and only the top-level `.git` is pruned, so `sub/.git/x/.claude` is found too | `agentControlChanges.test.ts` (links and files named so), `hasAgentFolder.test.ts`, `SandboxShell.test.ts` (command text), A7 repro in a real sandbox: a symlinked `sub/.claude` and `deep/.git/x/.claude` are found and `Skill` / `Agent` are denied |
| Third guard (realpath of the skill or agent) | **Not built.** The `Skill` and `Agent` tool inputs name a skill, not a path, so the runner cannot resolve which file the CLI would load. The first two guards cover every `.claude` / `.codex` entry below the worktree; **superseded by 8.10**, which does not rely on them | |
| `commitAll` / `workingDiff` went into embedded repos (a nested repo's `filter.*.clean` ran as root) | `stageAll`: `git add --all -- . ':(exclude,literal)<folder>'` for each untracked repo (`ls-files --others` names one as a folder without looking inside) and each gitlink of the index. `--ignore-submodules=all` was already in the runner config. A filter driver needs a definition in a config the agent can write only inside the nested repo, which is never entered, so no separate override of `filter.*` / `diff.*` was added | Linux: a nested repo whose config names a clean filter; it does not run on two commits and a diff; without the exclusion it does |
| `bundleHeader` read 4096 bytes | reads 64 KiB and every capability line up to the first line that is not one; more than 64 of them, or no end of the header within what was read, is refused | `importChecks.test.ts` |
| `chownSync` of the CLI home followed a link planted in /tmp | a non-directory at the name is removed, and the owner is set with `lchownSync` | Linux: a planted link is replaced and its target keeps its owner |
| `log` without `--root`; trailing dots on `.claude` | `--root` added; `hasAgentFolder` normalizes names | |
| Code rules | `ChangedPath`, `ImportLimits` in model files, `ObjectTally` in its own file; the loops with an `if` in `agentControlChanges` and `RunRepos` are flat (`flatMap`, `filter`) | |

### 8.10 No project scope for the CLI: GSD is given explicitly (2026-11-12; same worktree, uncommitted)
**Why.** The narrow check of 8.9 proved with the real CLI binary that the runtime `find` can never be a guard. The CLI finds a nested skill when a file is *read* (it walks from the file's folder up to the cwd and `stat`s `<dir>/.claude/skills`, following links), caches it with its front matter `hooks:`, and `Skill` then uses the cache. So a skill removed after the read (1), in a folder the sandbox user cannot list but the CLI can reach (`chmod 311`) (2), or made after the last look (3) all ran as uid 1000 with the runner's secret present.

**Decision.** A sandboxed or GSD run loads **no setting source** of its worktree (`settingSources: []`), so the CLI does no project discovery at all. What GSD needs comes as `AgentRequest.extensions` (`AgentExtensions`), read by the runner from places the agent cannot write, through the SDK 0.3.286's own options (checked against the real CLI before building):
| GSD piece | Given as | Note |
|---|---|---|
| commands (`.claude/commands/gsd-*.md`, 72 files) | a **local plugin** `gsd` in a runner-owned folder (`<tmp>/powerloom-gsd-plugin-XXXX`, mode 0755/0644, made after the install and before the control files are locked; plain files only, no link) | The CLI names them `gsd:gsd-plan-phase`; **`Skill("gsd-plan-phase")` resolves too**, so the prompts' `/gsd-plan-phase` still works. |
| sub-agents (`.claude/agents/gsd-*.md`, 35) | the SDK's `agents` option, by exact name | Name, description, tools and body only: nothing else of the front matter, so no agent file can add a hook. Plugin agents would have been `gsd:gsd-executor`, which GSD's workflows do not ask for. |
| the three allowed hooks and permissions (`settings.local.json`) | the SDK's `settings` option (flag layer), merged *under* the runtime's `autoMemoryEnabled: false` and `disableSkillShellExecution: true` | The hooks still run the scripts in the worktree's top-level `.claude`, which is the runner's and read-only to the agent. |
| the `Skill` tool | offered whenever the request has plugins (was: whenever it had the project source) | |

The install itself stays in the worktree (GSD's workflows call `node .claude/gsd-core/bin/gsd-tools.cjs` and read its templates; those are plain tool use and need no discovery). The plugin folder is removed when the run ends. The import check, the branch check at open and the runtime `find` stay as defense in depth and as a readable message; nothing relies on them.

**Proof** (`cliDiscovery.docker.test.ts`, Linux root, needs `GSD_CORE_DIR`; the real CLI binary as uid 1000, the production `buildSdkOptions` and shell hook, a scripted fake Messages API, no model called): controls first, with the project scope loaded as before, the remove-after-read attack and the unlistable folder both run the hook (uid 1000, the runner's secret in the environment); then with the extensions and no project scope, the remove-after-read, unlistable, appears-later and linked-`.claude` skills and a nested agent are never found, and no marker is written. GSD still works: `Skill` finds `gsd-plan-phase` bare and qualified, the `gsd-executor` sub-agent launches, a hook given in the run's settings runs, and GSD's own secret read guard blocks a read of `.env`. A first version of the test only passed because the shell allowlist refused the scripted `mkdir`; the controls found that, and the files are now made by the sandbox's commands directly.

**What changes for a GSD run.**
- The repo's own `CLAUDE.md` is no longer loaded by the CLI (it reads it only with the project source). User decision: a GSD run keeps it, **read from the run's base branch**. `RepoCache.readBaseFile` runs `git cat-file -s` and `git show origin/<base>:CLAUDE.md` with the runner's hardened git in the shared clone (never the worktree's file, the run's branch or the run repo), skips the file when it is missing or over 64 KB (one log line), and `projectInstructionsSection` adds it to the system prompt as a section `# Project instructions` after the run's own prompt. Top-level file only: no nested `CLAUDE.md`, no `CLAUDE.local.md`. Tests: `readBaseFile.test.ts` (a worktree edit and a commit on the run's branch do not change what is read; missing, nested path, oversized), resolver tests (a GSD run only; skipped with a log line).
- The CLI's commands for GSD are listed as `gsd:…`; sub-agents keep their names.
- `SandboxShell.ts` imports the existing `shellQuote`.

### 8.11 Follow-ups of the security check of 8.10 (2026-11-12; same worktree, uncommitted)
| Finding | Fix | Test |
|---|---|---|
| `subagentFile` ignored a YAML-list `tools:`, so `gsd-security-auditor` and `gsd-nyquist-auditor` got every tool of the run | the front matter is read by key, with comma lists, `[a, b]` lists and YAML lists, for `tools` and `disallowedTools` (kept); an agent whose `tools` (or `disallowedTools`, when present) can't be read, or that has none, is not given, with a log line | both forms, quoted, Windows line ends, unreadable cases; the real install gives 35 agents, each with its tools |
| non-GSD sandboxed runs could keep `["project"]` | `inWorktree`: `settingSources` is `[]` for a GSD run and for every run with a run repo (a sandbox) | resolver test |
| plugin folders were left by a run that was cut off or failed to start | removed in the failed-start path; `sweepGsdExtensions` at the runner's start removes `powerloom-gsd-plugin-*` older than 6 hours | resolver and sweep tests |
| `prepareSandboxOwnership` handed the whole worktree to uid 1000, then took `.claude` back | the folder itself is chowned non-recursively and then everything but the control paths; the control paths are not touched | Linux: a file in `.claude` with another owner keeps it and its change time |
| the CLI's bundled skills (`update-config`, `plugin-authoring`, ...) are offered through `Skill` | `CLAUDE_CODE_DISABLE_BUNDLED_SKILLS=1` hides `update-config` but **not** `plugin-authoring` (tested with the real CLI), so it is not used. The SDK's `skills` option does it: `AgentExtensions.skills` lists the plugin's commands (`gsd:<command>`), every other skill is hidden and the Skill tool refuses it ("not in this session's skills allowlist") | real CLI: both bundled skills are absent from the listing and refused, `gsd-plan-phase` launches; a control shows what the variable alone leaves |
| the nested-agent assertion could pass on the runtime guard alone | the scenarios run with the runtime look switched off, and the CLI's own answer is asserted: `Agent type 'evil' not found. Available agents: ...` | `cliDiscovery.docker.test.ts` |
| tidy-ups | `SubagentParse` in its own model file, the unused import and stale comment in `WorkspaceResolver` removed, `PowerLoom/README.md` corrected, the counts in 8.10 corrected (72 commands, 35 agents), the dense returns split | |

---

## 9. Stage 3 as built (2026-11-13): Codex runs in the sandbox, and GSD runs on Codex

Stage 3 (C1 to C3) is uncommitted in worktree `silly-swirles-926442`, on top of `powerloom-flow` 64de6d70. This is what the code does; where it differs from §5 it says so.

### 9.1 C1: what was taken from the parked branch, and what was left

Source: `claude/powerloom-flow-gsd-codex-3ee2ee` (uncommitted, based on 483a59ea, read only).

**Taken** (the Codex adapter had not changed since its base, so these came over as they were, with tests):
- the Codex event mapper's tool-call count, `CodexRollouts` / `CodexUsageMeter` / `settledUsage` (a sub-agent's rollout is a thread of its own; its tokens count in the run's budget), `CodexToolServer`'s `verbatim` results and text rewriter, `ToolDefinition.verbatim`;
- `codexSkillNames` (`/gsd-x` and `Skill gsd-x` become `$gsd-x`) and the GSD note in the developer instructions, rewritten for 9.3;
- `RunLimits.maxToolCalls` (default 1500; the per-agent option "Tool calls per run (Codex)");
- the GSD preparer's `--codex` install and `gsdRuntimeConfig` (a Codex run gets `runtime: codex` and `resolve_model_ids: omit` and no Claude `model_overrides`; a Claude run takes them out again);
- `multi_agent` following the `subAgents` grant;
- `implementationPolicy`'s refusal of the ship skill's and workflow's files and globs (a Codex run has no `Skill` tool to refuse).

**Left out, because stage 2 replaced it:**
- the move of the guards to `src/guards/` and the parked allowlist, git and control-file rules (`gitAllowlist`, `controlFilesGuard`, `gitSafetyEnv`): the current `shellAllowlist`, `gitSegment`, `controlPaths`, `workspaceGuard` and the sandbox's read-only mounts do that work;
- `gsdToolPath` / `withTrustedGsdTool` and the `GSD_CORE_DIR` rewrite of GSD's tool, and `WorktreePlanningFolder`'s trusted tool: the tool runs in the sandbox, from the read-only install;
- `worktreeShell.ts` (the runner's `spawn("bash")`) and `worktreeFiles.ts` (runner file calls): replaced by 9.2;
- the parked `workingDirectory: request.cwd`: see 9.3.

**Fixed on the way:** the parked `CodexRollouts.dayFolders` split an absolute path and joined it again, which drops the leading slash, so on Linux (the runner) a sub-agent rollout in the next day's folder was never found and its tokens not counted. Found by the Linux run of the parked tests (three failed there, none on Windows); the folder is now taken with `dirname`. The tests that used the real clock got a fixed one.

### 9.2 C2: the Codex tools in the sandbox

| Item | As built |
|---|---|
| Tools | `codexTools` (`adapters/codex/`) offers the request's tools and, for a run with a `cwd`, the grants' `Read`, `Edit`, `Write` and `Bash` (Claude's names and fields; `Bash` also takes `run_in_background`). Every call passes the run's policies first: `secretsGuard`, `workspaceGuard(cwd)` when the run writes, then the request's own policy; the same as a Claude run's hook minus `realPathGuard` (it checks runner files; a Codex run has none). The request's own tools are guarded too. |
| Paths | `worktreePaths.ts` makes a path absolute against the worktree. The policies are asked about it **normalized and relative to the worktree**: `.planning/../src/x` is `src/x`, `.planning//config.json` is `.planning/config.json` (the Claude hook still hands its policies the raw text); a path outside stays absolute, so the folder guard sees it. `$HOME/.codex/gsd-core/…`, `${HOME}/…` and `~/…` name the worktree's read-only copy of the install, and only that folder. |
| Shell | `WorktreeBash` calls the run's **`ShellHost`**, the same `SandboxShell` as a Claude run: the same policy chain, a host that fails refuses the call (fail closed), no host refuses it (`NO_HOST_REASON`, now in `shell/noHostReason.ts`), `run_in_background` and the run's `AbortSignal` are passed on (the host cancels in the sandbox), timeout 120 s by default and 600 s at most, and the shell **keeps its folder** from one call to the next from the host's `folder` (what the Claude tool does through the replay). A build or test goes to `request.shellRoute` first (restore once, build log), as in the Claude hook; a route that fails refuses the command. **`AGENT_SHELL_LOCAL=1` is not honoured for Codex:** there is no runner shell for Codex at all, so no runner `spawn("bash")` serves an agent command. |
| Files | New **`FileHost`** (`models/FileHost.ts`, `AgentRequest.fileHost`), made by the runner as `SandboxFiles` over the run's `RunSandboxHandle` (reopened once when the service lost the sandbox, like a command). Read, edit and write go to the sandbox service's `FileEditor`, whose roots are `/workspace` and the mounted worktree (stage 2). New: `POST /sandboxes/{id}/read` (`FileEditor.read` and `numberedLines`: `cat -n` style, 2000 lines, 2000 characters a line, 120,000 characters in all, and a note says where to go on), `SandboxClient.readFile`. `FileEditor` now answers a file the container refuses (a read-only mount, a file too large) as a reason (422), not as a failure of the service (500). With no file host the file tools refuse; no runner file call serves a Codex file tool. |
| Sandbox for file tools | `WorkspaceResolver` gives a **Codex** run with `readCode` or `editCode` (not only `shell`) the sandbox, a git dir of its own and the file host, since its file tools work there. A Claude run keeps the CLI's own file tools and gets no file host. |
| Codex's own tools | `shell_tool: false`, `sandboxMode: "read-only"`, no network, `project_doc_max_bytes: 0` and the env of `cliBaseEnv` are unchanged. The probe (9.4) shows the CLI offers no shell, patch, file or exec tool at all (not even a refused one); a scripted call of `apply_patch`, `shell` or `exec_command` is answered as unsupported and writes nothing. |
| Sandbox fixes found on the way | `ContainerFileStore.write` ends on the content's length (`head -c N`) instead of waiting for end of input, and `ContainerExec.run` waits until Docker says the process stopped before it reads the exit code. On Docker Desktop for Windows the stream of a process that prints nothing ended before the process did, so every file write came back as "exit code -1" (this is the stage-2 note "`files.writeFile` fails on Docker Desktop"). |

### 9.3 C3: what the Codex CLI discovers, and how it is closed

Probed with the real Codex 0.164 binary against a scripted Responses API (`codexDiscovery.docker.test.ts`, 9.4):

- **From its working folder it reads skills, and nothing else of the project.** `<cwd>/.codex/skills` and `<cwd>/.agents/skills` become skill roots at the start of the thread: the model is listed their skills and loads one that is mentioned. Not read, even from the working folder, in the production configuration: `AGENTS.md` and `AGENTS.override.md` (`project_doc_max_bytes: 0`), `<cwd>/.codex/config.toml` (also with the folder marked trusted in `CODEX_HOME/config.toml`: no developer instructions, no project MCP server), `.codex/hooks.json` (`hooks: false`).
- **A nested `.codex/skills` or `AGENTS.md` is not a root, and a file read never makes one.** The CLI reads no file itself (only the MCP tools do), so the Claude CLI's bypass, a nested skill found when a file is read, does not exist in this CLI. Skills planted or changed during the run are not picked up either (the roots are fixed at the start).
- It also reads `$HOME/.agents/skills` (user level) and `$CODEX_HOME/skills/.system` (its bundled skills).

Closed by construction, in the spirit of §8.10 (no project scope):

1. **The thread works in an empty folder of the runner's own.** `codexThreadOptions` keeps a thread folder of the runner's own (made below the Codex home, see 9.6); the parked branch's `workingDirectory: request.cwd` is not taken. Nothing below the worktree is a skill root, config, instruction file or hook, however nested, hidden or late. The developer instructions say where the worktree is (`Your worktree is <path>. Bash starts there and runs in your sandbox; give Read, Edit and Write paths relative to it`).
2. **GSD's skills are given, not discovered** (`codexGsdExtensions.ts`, `AgentExtensions.cliHome`). Right after the install, before the control files are locked and before the agent can write, the install's `.codex/skills/<name>/SKILL.md` are copied (plain files and plain names only; a link is never followed) into `<tmp>/powerloom-gsd-home-XXXX/.agents/skills` (no publishing skill), and the Codex CLI is started with `HOME` and `USERPROFILE` set to that folder. It lists GSD's skills from there (72, less the two that publish, 9.6), and `$gsd-plan-phase` loads the runner's copy: an edit of the worktree's `SKILL.md` never reaches the model. The folder is removed when the run ends, and one a cut-off run left is swept at the runner's start (after 6 h). Other Codex runs keep the runner's HOME, as before. (On a Windows runner the CLI finds the user's home by the system, not by `HOME`; production is Linux, and the probe runs there.)
3. **The install itself stays in the worktree**, root-owned and mounted read-only in the sandbox. Its workflows and references are plain files read through `Read` (`.codex/gsd-core/…`, relative to the worktree); its tool runs in the sandbox.
4. **`$HOME/.codex/gsd-core` in the sandbox.** GSD's Codex skills and agents name `$HOME/.codex/gsd-core/bin/gsd-tools.cjs`. Every exec in a sandbox that has a worktree (the run script and the background script in `commandScripts.ts`; the worktree's path is an argument the service sets itself from the validated `SandboxWorktree`, never from the caller's command) links `$HOME/.claude/gsd-core` and `$HOME/.codex/gsd-core` to the worktree's read-only copies. The home is the sandbox's tmpfs. The script leaves a `$HOME/.codex` (or `.claude`) that is itself a link alone, removes whatever the agent put at `gsd-core` (a real folder included: `ln -sfn` would have made the link **inside** it, leaving the agent's folder in place) and then makes the link. An agent that deletes or replaces the link gets the right one back at the next exec; one that links its `$HOME/.codex` elsewhere gets no link, and nothing is made where the link leads. (Corrected in 9.6; the first version used `ln -sfn`.)
5. **The shell allowlist still refuses `$HOME` words and unquoted `$`** until stage 4 (R1), so the model is told to use the relative form (`node .codex/gsd-core/bin/gsd-tools.cjs …`). The `$HOME` path is proven at the host level (9.4); `Read` accepts the `$HOME/.codex/gsd-core` form already. **Superseded by §10:** the refusals are gone and both forms run in the shell.

### 9.4 Proof

All with real Docker, throwaway volumes and containers and a fake model API; the live compose project, its containers, its volumes and its database were not touched.

| Test | What it proves |
|---|---|
| `codexSecretRepro.docker.test.ts` (22 tests; Windows with Docker Desktop, and Linux root) | A7's repro through the **Codex MCP `Bash` and `Read` tools**, called over real MCP against the real `SandboxShell`, `SandboxFiles` and service. `cat /proc/1/environ`, `/proc/$PPID/environ`, `env`, `node evil.cjs`, a planted hook, `git -c core.hooksPath`, `git bisect run`, `git rebase --exec`, `git difftool -x` and a background process: no output holds `SEKRIT` (the test process holds fake `DATABASE_URL`, `SANDBOX_TOKEN` and `CODEX_ACCESS_TOKEN`), with the production guards and with a policy that allows everything. `Read` of a link to `/proc/1/environ` reads the **sandbox's** own environment (no secret); `/proc/1/environ` itself and `../../…` are outside the roots. A `Write` / `Edit` through a link to a runner file leaves the file unchanged. `.claude`, `.codex` and the `.git` pointer refuse a write, an edit, a shell write, a rename and a delete, and hash the same afterwards. The shell keeps its folder, `.planning` is writable, `$HOME/.codex/gsd-core` is linked on every exec (also after the agent deleted it), a push is refused (and with the guards off it finds no network). |
| `codexDiscovery.docker.test.ts` (11 tests; Linux, the image's Codex binary, a scripted Responses API: `testing/FakeResponsesApi.ts`) | The control (a thread started in the worktree) lists the planted `.codex/skills` and `.agents/skills`, so the probe can see what it looks for. The production run lists none of what is planted at the top, nested at any depth, or written **during** the run (skills, `AGENTS.md`, `AGENTS.override.md`, `.codex/config.toml` with a project MCP server, `.codex/hooks.json`, `.codex/AGENTS.md`); none of it reaches the model in any request, and the planted server and hook leave no marker. The tool list is the same in the last request as in the first. The model has `Bash`, `Edit`, `Read`, `Write` (namespace `mcp__agent`) and no shell, patch, exec or file tool. With the real GSD install (`GSD_CORE_DIR`): the 70 skills (72 less the two that publish) are listed from the runner's home and none from the worktree; `$gsd-plan-phase` loads `codex_skill_adapter`; an edit of the worktree's skill file does not reach the model; without the runner's home no GSD skill is listed; the workflow files read with `Read`, relative and in the `$HOME` form, are the same file. |
| `codexGsdSandbox.docker.test.ts` (5 tests; Linux root) | The real GSD install put into a worktree of a throwaway volume by the runner's own preparer and locked as the runner locks it, in a real sandbox container, through the Codex MCP tools. `node .codex/gsd-core/bin/gsd-tools.cjs planning inspect` (guards on) prints the worktree's own `.planning`; `node "$HOME/.codex/gsd-core/bin/gsd-tools.cjs" planning inspect` prints the same; both links exist; a `.planning` write works and the next command sees it; a commit in the sandbox carries the run's identity; the install cannot be changed (file tool and shell); a push is refused. |

Unit tests: `worktreeTools`, `codexTools`, `worktreePaths`, `CodexWorkspaceRun` (a stand-in thread over real MCP), `codexOptions`, `codexSkillNames`, `codexGsdExtensions`, `GsdWorktreePreparer` (runtime round trip), `WorkspaceResolver` (Codex), `FileEditor`, `SandboxFiles`, `SandboxClient.readFile`, `requestBodies`, and the parked usage and mapper tests.

### 9.5 Not done, and findings for the next stage

- **Done in §10 (R1).** The shell allowlist's refusals of `$HOME`, `$` and redirects stay for R1. Until then GSD workflows that use GSD's lookup shim (`_homes() { set -- … }`, variable assignments, `$(…)`) are refused in the shell, for both runtimes.
- A run with the shell grant but no worktree has no Codex `Bash` (the worktree tools need a worktree; the Claude one gets a sandbox with an empty `/workspace`). A Codex run with no code grants has no worktree tools, as before.
- **The Codex CLI runs as root in the runner container** (the Claude CLI as uid 1000). It reads no runner file on the agent's behalf, has no shell, patch or exec tool and no network, and starts in an empty folder; its token stays where §3 left it. Running it as uid 1000 needs a spawn hook the Codex SDK does not have.
- The Claude hook hands its policies the raw path (`.planning//config.json`, `.planning/../src/x`); the Codex tools hand them the normalized one. `planningDocsOnly` and `implementationPolicy` match on segments, so the same normalization is worth doing on the Claude path. Not changed here.
- A link inside the worktree that leads elsewhere inside it is not seen by the policies (as for Claude); the sandbox can only reach its own mounts through it.

### 9.6 Security review of stage 3 (2026-11-13): fixes

The review found no merge blocker. Fixed:

| Item | Fix | Test |
|---|---|---|
| S1: `spawn_agent {message: "run $gsd-ship now"}` made the CLI load the whole ship skill from the runner's home copy, where no MCP policy sees it | `codexGsdExtensions` copies no publishing skill: `gsd-ship` and `gsd-pr-branch` (the skills whose workflows push or open a pull request) are left out of `cliHome` for every GSD run on Codex, not only implementation ones (the runner copies before it knows the run's kind, and no planning run needs them). GSD now lists 70 skills. The `implementationPolicy` refusal of the skill's and workflow's files stays as the second line. | `codexGsdExtensions.test.ts`; `codexDiscovery.docker.test.ts` (70 listed, no ship skill; `$gsd-ship` in the message and in a sub-agent's message loads nothing) |
| S2: the CLI reads `.agents/skills` of the folders above its working folder up to a project root (a `.git`), and the thread folder was in `/tmp` | The thread folder is made by `threadFolder`: `<CODEX_HOME>/threads/run-XXXX`, the parent owner-only (0700, the Codex home is root's 0700 in the runner), never `/tmp`; and `project_root_markers: []` is set, so no folder above counts as a project root. Probed with the real CLI: with the default markers a `.git` and `.agents/skills` above the thread folder are read; with `[]` they are not. | `codexDiscovery.docker.test.ts` (the control, and a `.git` + skills planted in `/tmp` and in the Codex home are not read) |
| S3: `ln -sfn` put the link inside a real folder the agent had made at `$HOME/.codex/gsd-core`, and followed a `$HOME/.codex` that was a link | See 9.3 point 4. | `codexSecretRepro.docker.test.ts` (steered folder replaced by the link; a linked `$HOME/.codex` left alone, nothing made where it leads) |
| F1 | The probe asserts the exact tool set of the CLI (`list_mcp_resources`, `list_mcp_resource_templates`, `read_mcp_resource`, `request_user_input`, the `mcp__agent` namespace with `Bash`, `Edit`, `Read`, `Write`), not a list of missing ones. | `codexDiscovery.docker.test.ts` |
| F2 | `realPathGuard(cwd)` is in the Codex policy chain for the file tools: a path through a link that leads out of the worktree is refused before the file host is asked. This is a check of the runner's view of the worktree (an `lstat`/`realpath`), not a file call that serves the tool. | `codexTools.test.ts` (Linux; skipped where links need a privilege) |
| F3 | `.agents` is a control folder like `.claude` and `.codex`: a control path for the file tools (`isControlPath`), refused in a run's commits at any depth (`hasAgentFolder`, so the import check), an agent working folder that never reaches history, locked read-only, made as a real folder with an ignore-all `.gitignore` (`ensureControlFolders`), kept root's by `prepareSandboxOwnership`, checked by `brokenControlPaths`, and mounted read-only in the sandbox (`worktreeMounts`). A repo that tracks its own `.agents` now needs its base to carry the same content, as with `.claude`. | `hasAgentFolder.test.ts`, `worktreeMounts.test.ts`, `worktreeMounts.docker.test.ts` |
| F4 | `ContainerFileStore.write` checks the file's size after `head -c N` and fails (exit 5, "fewer bytes arrived than the N sent") when it is short. | `ContainerFileStore.test.ts` |
| Code rules | `BashCall`, `WorktreeTarget`, `SandboxedRun` and `ScriptedStep` are in model files of their own. | |

---

## 10. Stage 4 as built (2026-11-14): the hotfix refusals relaxed, the runner shell path removed

Stage 4 (R1 to R3) is uncommitted in worktree `unruffled-pare-8f6ddd`, on top of `powerloom-flow` d45998cb (stages 2 and 3 merged). R4 (the paid smoke run) is the coordinator's, on live. Where the build differs from §2.7 and §5 it says so.

### 10.1 R1: what was relaxed, row by row of §2.7

| Refusal of the hotfix | Now | Where |
|---|---|---|
| Unquoted `$`, `$(…)`, backticks, variable assignments | **relaxed** | `shellAllowlist.ts` is gone; nothing reads a command's expansions any more |
| Redirects to files, `--output*`, `bundle`, `archive`, `format-patch` | **relaxed** | `gitSegment.ts` no longer reads options; the read-only mounts stop writes to control paths |
| `node <any>` (was: only GSD's tool), `npx`, `python`, `find -exec/-fls/-delete`, `rg --pre`, `grep -O`, any program (was: git, GSD's node tool and ten listing commands) | **relaxed** | there is no allowlist of programs; a command is allowed unless it publishes |
| `git -c / --config-env / --exec-path`, `git config` writes, `init`, `init-db`, `apply`, `checkout-index`, `update-index`, `hash-object -w`, `update-ref`, `mktree`, `bisect run`, `rebase --exec`, `difftool -x`, `submodule foreach`, `filter-branch` | **relaxed** | `gitSegment.ts` keeps only `gitCommand` (the subcommand after git's own options, `-c` and `--config-env` now counted as options with a value) |
| Absolute paths, `..`, `~`, `$HOME` in shell words | **relaxed** | `workspaceGuard.ts` (shell part) no longer reads paths; `isOutside` stays for Write, Edit and NotebookEdit |
| Control-path words in `mv`, `checkout`, `restore`, `rm` and the like | **relaxed** for the shell, **kept** for Write and Edit | the sandbox mounts `.claude`, `.codex`, `.agents` and the `.git` pointer read-only; `isControlTarget` still guards the file tools |
| `git push / fetch / pull / clone / remote`, `gh pr`, `az repos pr` | **kept**, with "commit locally and leave publishing to a person" | `publishingCommands.ts` (`publishingLabel`): the old regexes for push, `gh pr` and `az repos pr`, and a quote-aware read of each segment for `fetch`, `pull`, `clone`, `remote` |
| Not in §2.7: `git worktree remove / move / prune / lock / repair` (only `add` and `list` were allowed) | **relaxed** | it guarded the runner's cache of worktrees; in the sandbox it touches only the run's own git dir, which has no `worktrees/` entry for the worktree, and the `.git` pointer is read-only |
| Backslash outside quotes, `$IFS` and other parser tricks | **gone with the allowlist** | they only mattered to a text check that decided what runs |

Kept as they were (they protect the runner's own processes): the Write/Edit control paths, `secretsGuard` (also for a command's text, so a command that names `/proc/…`, `.env`, a key file or `.git/config` is still refused with that reason; the sandbox is the boundary, this is a readable stop), `realPathGuard`, `RUNNER_GIT_CONFIG`, `CommonConfigGuard`, `lockControlFiles`, the import checks (`agentControlChanges`, `importChecks`), the early commit check (`commitRefusal`, which still reads `git commit` and GSD's `commit` for working files) and the no-project-scope rule. `commandSegments` (now in `shellSegments.ts`) is still how the commit check, the build route and `buildChecks` read a command.

`WORKTREE_SHELL_RULE` (now `worktreeShellRule.ts`) and `WORKTREE_SHELL_CONTRACT` say what the shell is: your own sandbox, any program, no network, no runner secrets, only the worktree, its git dir and a temp folder, control folders read-only, builds restore packages once, commit locally, publishing is a person's step. The old "Why: the shell runs on the runner" line is gone. `CODEX_GSD_NOTE` no longer says the shell refuses `$HOME` and `$(…)`: both forms of GSD's tool work.

### 10.2 R2: the runner shell path is removed (not kept behind a switch)

The brief allowed either removing `cleanShellCall.ts`, `shell/AgentShellEnv.ts` and `SdkOptionsHost.shellEnv`, or keeping them behind `AGENT_SHELL_LOCAL=1`. **They are removed, and `AGENT_SHELL_LOCAL` does nothing any more**, because the reason for the switch went with R1: with the refusals relaxed, a runner shell would run an agent's `cat $(echo /proc/1/environ)` or `node -e` in the process that holds every secret. Fail closed (decision Q1) is now the only mode: a run with the shell grant and no `shellHost` has every `Bash` denied (`NO_HOST_REASON`). Dev on a PC without Docker has no agent shell; the flowdev stack (Docker Desktop) has one.

- Removed: `cleanShellCall.ts` and its test, `shell/AgentShellEnv.ts` and its test, `SdkOptionsHost.shellEnv` and `shellLocal`, `ClaudeRuntimeOptions.shellLocal`, the `shell` parameter of `toolPolicyHook(s)`, the `AgentShellEnv` export, `localPlanningInspector.ts` (the runner's own `planning inspect`; `inspectorFor` now fails for a run without a sandbox, so the runner never executes a worktree file).
- Kept: `shellEnvironment` and `withShellEnvironment` (the minimal environment of a process the runner itself starts in a worktree, the GSD installer), `gitShellConfig`, `RUNNER_GIT_CONFIG`.
- **`buildRouting` no longer decides where a command runs.** Every allowed command goes to the sandbox; `isSandboxBuildCommand` only picks the ones that get the build route's treatment (restore once, build log, failure digest). The hook's order is now **policy → nested-customization check → route (builds) → host → replay**: before, the route was asked first because the allowlist refused `dotnet` and `npm`; with that gone, a command the policy refuses is never routed (`shellRouteHook.test.ts`).
- Grep: no `spawn("bash")`, `bash -c` or `/bin/sh` in `AgentRuntime/src`, `packages/agents/src` or `apps/agent-runner/src` outside tests and test support (`spawn` there starts the Claude and Codex CLIs, the runner's git, `tar` for the copy snapshot and the Codex login only).
- `agentShellHotfix.test.ts` now holds only the cases of the runner's own git (hooks, `core.fsmonitor`, textconv and filter programs, credential and signing programs); the cases that drove an agent's shell through `AgentShellEnv` (clean environment, `env -i`, git hooks off for the agent's `git`, the lock tests that used the agent's shell) went with it. The agent's shell is covered by the Docker repros below.
- Also: the nested `find` of `SandboxShell.nestedCustomizations` now looks for `.agents` as well as `.claude` and `.codex` (pruned at the top level, found at any depth), and its refusal names all three.

### 10.3 Proof

All with real Docker, throwaway volumes (`wtit-proof-*`), the `powerloom-app` image as root with this worktree bind-mounted, and a fake model API; the live compose project, its containers, volumes and database were not touched.

| Test | Result | New in stage 4 |
|---|---|---|
| `secretRepro.docker.test.ts` (A7, Claude hook + real `SandboxShell` + service) | 38 pass, 0 fail (29 for R1, 9 for 10.5: hand-over after the quiesce with and without commits, the forking process and the login profile, `plain` against login, the `kill -1` control); latency p50 112 ms, p95 131 ms | Attacks through the newly allowed forms, each also with the production guards: `cat $(echo /proc/1/environ)`, a path built from variables (`p=/pr; cat ${p}oc/1/environ`), a backtick substitution, `env > out.txt` then `cat`, `node -e` reading `process.env` and `/proc/1/environ`, `python3 -c`, `find -exec cat`, `rg --pre`, `git -c core.fsmonitor`, `git init` of a repo of its own. None prints `SEKRIT`, and with the allow-everything policy each runs in the sandbox (`HOME=/home/sandbox`, uid 1000). The production guards still refuse the ones that name `/proc` (`secretsGuard`) and let the variable-built one through to the sandbox, which shows nothing. |
| `codexSecretRepro.docker.test.ts` (same attacks through the Codex MCP `Bash` and `Read`) | 31 pass, 0 fail | The same new attacks; `node "$HOME/.codex/gsd-core/bin/gsd-tools.cjs"` now runs through the production guards too |
| `cliDiscovery.docker.test.ts` (real Claude CLI as uid 1000) | 9 pass, 0 fail | none needed: it plants its files with the sandbox's own commands; with the allowlist gone the scenarios run exactly as before |
| `codexDiscovery.docker.test.ts` (real Codex CLI) | 11 pass, 0 fail | none needed |
| `codexGsdSandbox.docker.test.ts` (real GSD install, Codex tools) | 5 pass, 0 fail | none needed |

### 10.4 Results of the suites

| Suite | Result |
|---|---|
| AgentRuntime, Windows | 545 tests, 530 pass, 13 skipped, 2 fail: the two known Windows-only ones (`RepoCache writes` line endings, `skillReferences` symlink `EPERM`) |
| AgentRuntime, Linux as root (`powerloom-app`, `GIT_CONFIG_NOSYSTEM=1`) | 569 tests, 567 pass, 2 skipped, 0 fail; `tsc` clean |
| `@powerloom/agent-runner` | 116 tests, 115 pass, 1 skipped |
| `@powerloom/agents` | 1196 tests, 1183 pass, 13 skipped |
| `@powerloom/sandbox` | 30 pass |
| `@powerloom/sandbox-service` | 258 pass |
| .NET (`PowerLoom.slnx`) | 1086 pass, 0 fail (no .NET code changed) |
| Typecheck, every workspace | clean except `apps/flow` (`@xyflow` missing in this checkout, as before) |

### 10.5 The hand-over after the run, found live (run 6541, 2026-11-14), and the review that followed

**What happened.** A Codex planning run succeeded; then `WorkspaceResolver.finish` -> `handBackBranch` -> `handOverRunBranch` -> `RunBundler.make` failed with "The sandbox has stopped: its main process ended (killing every process ends it)". The branch stayed at its base (no commit was lost), and the record, the run git dir and a worktree `.git` file naming that git dir were left behind.

**Why.** Not Codex, not an idle stop and not the agent. `finish` first runs the shell host's `quiesce`, and `RunSandboxHandle.quiesce` ran `kill -KILL -1` as the sandbox user. The container's main process is `sleep infinity` as uid 1000 under docker-init, so that kill ended it, docker-init exited and the container stopped; the bundle command that came next found no sandbox. Every sandboxed run would have hit it. The A7 repro never saw it because it called `handOverRunBranch` without the quiesce before it. A control test in `secretRepro` shows the old command stopping the sandbox.

**The first fix was not enough (security review, S1 to S3).** A kill script that runs inside the run's sandbox can be defeated by the agent: the script ran through the login shell, so a `~/.bash_profile` that exits for any command not marked as the agent's skipped it (the profile also stood in front of every other command of the runner's: `planning inspect`, the nested-folder look); and one `ps` snapshot killed pid by pid cannot catch `setsid -f sh hop.sh`, which forks a new copy while the script runs. The disk cap could also refuse the script (`CommandRunner.workingFolder`), and its answer was not read.

**What it is now.**
- **`quiesce` removes the run's sandbox** (`RunSandboxHandle.quiesce`: `client.remove`, then `forget`). Docker ends every process of the container at once; no script runs in it, so no profile, fork or disk cap can answer for it. A sandbox that cannot be removed throws, and `WorkspaceResolver` logs it (the sandbox is also removed at the run's end and at the runner's start). Nothing of the run goes with the container: the worktree and the run git dir are volumes. A later use (the writers' `planning inspect`, or a late call of the agent's) opens a fresh sandbox whose mounts are all read-only (see "second round" below).
- **The bundle is always made in a throwaway sandbox** of the vault's image with the worktree, the run git dir and the object store all mounted read-only (`handOverRunBranch(cache, access, run)`, `inThrowawaySandbox`, the same for the crash path `handOverLeftoverRun`). It has a home the agent never wrote, and it is removed before the import. The import checks are unchanged (one ref, `bundle verify`, fsck, descendant, caps, no control changes, compare-and-swap). With no sandbox service it throws and the git dir is kept. The hand-over request carries `runRepo` and `objectsDir`.
- **`RunBundler` names the run git dir** (`git --git-dir=<run repo>`), so it does not need the worktree's `.git` file, which names the shared clone again once the run is over.
- **The runner's own commands read no profile.** `CommandRequest.plain` (set only by the runner's code; the service reads it from the request body, the agent's tools never set it) runs the command in `bash --noprofile --norc -c` instead of the login shell (`commandScripts`: `LOGIN_SHELL_FLAGS`, `PLAIN_SHELL_FLAGS`, argument `$6` of `CALL_SCRIPT`). Used by the bundle, the `planning inspect` calls, the nested `.claude`/`.codex`/`.agents` look and the build route's failure digest.
- **`planning inspect` reads at most 4,000,000 base64 characters** (`MAX_RESULT_CHARS`): the size comes from the sandbox, which the agent writes into.
- **`DiskWatch` measures the run git dir** besides the workspace and the worktree (`Sandbox` passes `worktree.runRepo`; it is not a root of the file or command tools).
- **A bundle the runner refused is parked at once** (`RunImportRefusedError`, thrown by `RunRepos.import` only at the verification points: not a plain bundle, not exactly the run's ref, `bundle verify`, not descending from its base, the commit, object and size caps, a missing object, agent control files). A fetch that fails, a branch update that fails (a lost compare-and-swap, a ref lock), a bundle that cannot be read, a spawn failure or a full disk are not refusals: they are retried as infrastructure failures. `finish` and `importLeftoverRun` write the reason into the record (`RunRepoRecord.refusal`, `RepoCache.parkRunImport`), and `settleEarlierRuns` and the runner's start skip a parked record (`canStillBeTried`). Failures that may pass (no service, an unreachable sandbox) are still retried, counted up to three times.
- **Wording of the run git dir's settings** (`RunRepos`, §8.1): `core.hooksPath`, `core.fsmonitor` and the read-only `config` and `hooks` are defaults, not a protection. The sandbox writes the folder (a `commondir` file makes git read another config, and a planted `core.fsmonitor` ran on `git status` in the sandbox); only the sandbox contains what it runs. The runner never runs git with that folder as its git dir (`guardedRepoEnv` names the shared clone's) and never reads it: it creates it, takes a verified bundle and removes it.

**Second round (narrow check of the fixes).**
- **Nested-folder check cached (E5)** (see the third round below for what the check became). `SandboxShell.nestedCustomizations` remembered its answer until the next shell command, so a delayed writer (`setsid -f sh -c 'sleep 3; mkdir -p late/.claude/skills/evil && ...'`) wrote after an empty look and the second `Skill` call was let through. Now the look is made at **every** `Skill`, `Agent` or `Task` call, never remembered, and the call is also denied while a process of an earlier shell call still runs (`ShellHost.customizationLook`: every process but PID 1, the container's main process, and the look's own group and ancestors; run plain; see the third round). A call in flight cannot be told from what an earlier call left, so while any shell call is in flight the process check says nothing (a window of a few milliseconds between the look and the CLI's read remains while a parallel sub-agent's command runs; the CLI loads no project scope anyway, §8.10, and this check is the second line). A background process the agent started (`run_in_background`) also denies until it is ended; the message names it and how to end it. Builds leave no server behind (`MSBUILDDISABLENODEREUSE=1`, `UseSharedCompilation=false`, `DOTNET_CLI_USE_MSBUILD_SERVER=0` in the sandbox's environment), so a `dotnet build` does not make later skill calls wait.
- **After the quiesce a late call must not reopen a writable sandbox (SF1).** `RunSandboxHandle` has a closed state set by `quiesce`: any sandbox opened after it (`ensureOpen`, the retry in `inSandbox`) has the worktree, the run git dir and the object store all read-only, so a late call or a writer cannot append to the worktree or the git dir. `quiesce` first waits for a sandbox that is still being opened, so the removal does not miss it. The writers' `planning inspect` still works there (it reads, and writes only `/workspace/.out`). The runner makes a handle for every run; `rearm()` is for tests.
- **Removal is fail-closed (SF2).** `SandboxRegistry` deletes the entry only after Docker removed the container (one that is already gone counts); when Docker could not, `removeSandbox` fails, `DELETE /sandboxes/{id}` answers 500 and the sandbox stays registered, so the expiry and the next call try again; `removeWhere` answers only with the owners that are gone. `WorkspaceResolver` takes a quiesce that failed or took over 60 s as "not quiet": the run's branch is **not** handed over (nothing may still be writing the git dir), its git dir and record are kept, and the next run of the branch or the next start takes it. `RunSandboxHandle.remove()` (the throwaway) logs a removal that failed and answers false.
- **`BASH_ENV` (m3).** `CALL_SCRIPT` starts the command's shell with `env -u BASH_ENV -u ENV`, so a non-interactive bash does not source a file named by the environment whatever flags it runs with.

**Third round (the last check).** These are defence in depth: the guard that holds is that the CLI loads no project scope at all (`settingSources` is empty, GSD comes as extensions the runner owns; §8.10), proven by `cliDiscovery`.
- **One look, in the right order.** The two parts of the look ran as two commands, folders first and processes after, so a writer that was alive during the search could write and exit before the listing, and the call was let through with its file on disk. `ShellHost.customizationLook` is now **one command of the runner's own shell**: the listing of processes, the search for folders, the listing again (`customizationLookCommand`; `SandboxShell.customizationLook`). A process seen by either listing denies, and so does any folder. Whenever in the look a writer acts, one part sees it (test: a writer that waits for the look to begin, then writes and exits at once). Names print NUL-separated and turned into lines with a newline in a name made a `?`, so no name can pass for a marker line.
- **The run's git dir is searched too.** A link in the worktree (`sub -> <run repo>/x`) leads out of it, and the run's git dir is the one place besides the worktree that the runner sees at the same path (the sandbox's `/tmp` and home are not the runner's). The search covers the whole run git dir for the three names, so such a link finds nothing it did not already find; links to other places lead to the runner's own files, which the agent cannot write. This is defence in depth, not a proof of completeness, and the hook comment and this section say so.
- **Calls in flight (`CallsInFlight`).** The process listing is left out while a shell call is running, because a running call's processes cannot be told from a leftover. It now covers the agent's shell calls, the build route's runs and `run_command` (all counted on the run's `RunSandboxHandle.calls`), and a call counts only until its own timeout plus a 30 s grace has passed, so a call that never ends cannot switch the listing off for good. Builds in parallel with a skill call no longer cause a denial.
- **Background processes** are told: the start text says skills and sub-agents are refused while it runs and how to stop it (`kill -- -$(cat <pgidFile>)`); the denial names that group command and clips a wrapper's long command line.
- **A run is not settled while its sandbox is still registered.** `importLeftoverRun` (used by the runner's start and by `settleEarlierRuns`) asks the service whether a sandbox of the run's owner is still listed (or cannot say) and, if so, keeps the git dir and says why: a sandbox whose removal failed can still write it. The runner's start removes orphaned sandboxes first, so a later start settles it.
- **Smaller:** a close whose removal failed no longer forgets the sandbox (`sandbox_close`); a "No sandbox" answer to a removal counts as removed (the quiesce, `remove()`, `sandbox_close`); `git bundle verify` and `merge-base --is-ancestor` are refusals only when git says no (exit code 1), while exit 128, a spawn error, EAGAIN or a timeout are retried (`refusedWhenGitSaidNo`); a late call after the quiesce is answered by a read-only worktree rather than refused, as designed (`RunSandboxHandle.quiesce`).

**State after a failed hand-over (with commits and with none).** Tested in `RunRepos.test.ts` (Linux, root), `settleRunRepos.test.ts`, `settleEarlierRuns.test.ts`, `importLeftoverRun.test.ts`, `WorkspaceResolver.test.ts` and `handOverRunBranch.test.ts`:
- After the writers (the cleanup after `execute`), `settleRunRepos` removes the git dir of a run whose branch was taken. For a run whose branch was not taken it keeps the git dir and the record and points the worktree's `.git` file back at the shared clone's admin dir (`RepoCache.pointRunWorktreeBack`), so a person's git, the runner and a later run no longer meet a pointer to a dead git dir. This is after the writers because `planning inspect` runs in the sandbox with the run git dir as the worktree's git dir.
- The next run on that branch opened without trouble before (it overwrites the pointer and makes its own git dir from the branch tip) but started from the old tip, so the earlier run's commits were left behind it; once the new run moved the branch, the earlier import was refused by the compare-and-swap (test "is left behind..."). Now `WorkspaceResolver.settleEarlierRuns` settles earlier runs of the branch first (`settleEarlierRuns`, through `importLeftoverRun`: throwaway sandbox, import, remove), and the new run starts from the tip that holds their commits. A run that cannot be settled (no sandbox service, parked) is logged and does not stop the new run; its git dir stays for a person.
- The import at the runner's start is as before, except that a refused bundle is parked at once. Run 6541's own leftovers (no commit; record, git dir and pointer) are settled by whichever comes first: the next run on `powerloom/pbi-40136`, or the next runner start.

**Proof.** `secretRepro.docker.test.ts` (38 pass; the two of the second round: the delayed writer is stopped while it runs and by the next look once the folder exists, and a late call after the quiesce gets a read-only worktree while a quiesce during an open removes that sandbox too; the third round adds three: a writer that waits for the look to begin then writes and exits is denied, a `.claude` in the run's git dir stops the call, and a run's own long command is not a leftover): after the quiesce the run's container is gone and the branch comes back through a throwaway sandbox, with commits and with none, and no throwaway is left; the agent's profile that skips every command not marked as its own and a process that forks itself every second are both dead after the quiesce (the container is gone, a fresh sandbox has none of them), the runner's nested-folder look still sees the planted `.claude` through that profile, and the bundle and import give the right tip and commit; a `plain` command reads no profile and an agent's command does; the control shows `kill -KILL -1` stopping the sandbox.

### 10.6 Not done, and left for the coordinator

- R4, the paid smoke run, as agreed.
- The vault plan note (`powerloom-flow-sandbox-shell-plan.md`) is not updated from here.
- `secretsGuard` still refuses a shell command that *names* `/proc/…`, `.env`, `*.pem` or `.git/config`, though the sandbox would show nothing. Stage 4 keeps it, so an agent that wants `cat /proc/cpuinfo` is refused with "targets a secret file (process files (/proc))". Narrowing it to the runner's own paths for the shell tool is a small follow-up if agents hit it.
- ForeignRefGuard is still wired only for runs with no sandbox (§7 row 12); such a run has no shell now, so it is dead weight for shell runs and could go in a later clean-up.
- The Claude hook still hands its policies the raw path (§9.5); the Codex tools hand them the normalized one.
