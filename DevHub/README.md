# DevHub

Configures and runs a project's local stack on this machine: the DevHub service and its UI, one generic Aspire AppHost, and the secrets and hook scripts around them.

This folder (in the AgentTools repo) holds no secrets and nothing of one project. Both live outside git in your dev-secrets store folder, written `<store>` below; `.gitignore` here blocks `values.*.json`.

**The store folder always comes from configuration**: the environment variable `DEV_SECRETS_VALUES_DIR` (PowerLoom's installer sets it for your account from the store you choose or already have), `Start-DevHub.ps1 -Store`, or for the AppHost `--values-dir` / `DEVHUB_VALUES_DIR`. There is no default folder: without one DevHub and the scripts stop and say so.

| File | What it holds |
|---|---|
| `<store>/projects/<key>/manifest.json` | The project's resources: what each one starts (type, repo, path, ports, readiness, `dependsOn`, switchable targets, hooks), the projects whose settings it gets (`configProjects`), whether it consumes the bus (`consumesBus`). No links: those are values. See "Manifest and AppHost". |
| `<store>/projects/<key>/map.json` | Beside the manifest. Repos, and per project: config key → value name, or a call to an app (`@orders.url`). |
| `<store>/values.<environment>.json` | One file per **environment** (user decision 2026-10-14): `values.dev.json` (Azure dev: connection strings, keys, every app's links `<app>-url`, `-key`, `-user`, `-connection`), `values.local.json` (`"$extends": "dev"`; every app's local links, e.g. `orders-url = https://localhost:7001`, plus local infrastructure overrides). A further file adds an environment. |
| `Use-DevSecrets.ps1` | Writes the secrets and routing of the services you run locally into their .NET user secrets. |
| `DevHub.AppHost/`, `DevHub.AppHost.Tests/`, `samples/` | The generic Aspire AppHost that runs a project from its manifest, its tests, and a small sample project to try it on. |
| `hooks/` | Steps a manifest can name (Deno cache, npm install, worker configuration, source identity); thin wrappers over the `LocalStack.*.ps1` and `DevSecrets.*.ps1` functions. |
| `Use-LocalPatches.ps1` | Applies a project's local-only code fixes and hides them from git. |
| `Start-DevHub.ps1` + `DevHub/` | DevHub: the configuration UI, and the HTTP API over the project's AppHost for PowerLoom's agents in Docker. |
| `skills/dev-local-run/` | The agent skill. |
| `DevSecrets.*.ps1`, `LocalStack.*.ps1` | Helpers the scripts and hooks dot-source. |

## Project folder

Everything of one project is in `<store>/projects/<key>/`:

| File | What it is |
|---|---|
| `manifest.json`, `map.json` | Above. |
| `patches/*.patch` | Local-only code fixes (`Use-LocalPatches.ps1`). |
| `hooks/`, further files | The project's own hooks and the files they mount or read; the manifest names them with `{manifestDir}`. Every hook lists in `reads` the named values its script reads itself (`[]` for none); a manifest without it is refused. |
| `cleanup.json` | `{"repos": ["<folder under D:/Projects>"]}`: repos whose worktrees `Remove-StaleArtefacts.ps1` looks at. |
| `dev-local-run.md` | The project's notes for the agent skill: services, URLs, request wording, setup traps. |
| `README.md` | Anything else a person needs to know about the project. |

## Manifest and AppHost

Which project a script or DevHub reads: `DEV_SECRETS_PROJECT` names a folder of `<store>/projects`; with exactly one folder there it is taken. `DEV_SECRETS_STORE_DIR` points at a folder with a candidate `manifest.json` and `map.json` (DevHub's UI checks a change on a copy that way).

`DevHub.AppHost` is one generic Aspire AppHost (Aspire pinned at 13.5.3): it names no service and runs a project from its manifest alone. Resources start by hand, with fixed ports and no proxy; how to run it is under "Start a local stack".

The manifest format and the other settings are in `DevHub.AppHost/README.md`.

`Use-DevSecrets.ps1` reads the same manifest through `Read-Services` (`DevSecrets.Manifest.ps1`): each resource's name and the projects it configures.

## Configure a local run

```powershell
./Use-DevSecrets.ps1 -Local web                 # web locally, all dependencies remote
./Use-DevSecrets.ps1 -Local web,orders          # web calls the local orders API
./Use-DevSecrets.ps1 -Local web -DryRun         # check only
```

Then restart the AppHosts / services.

- `-Local` lists the services you run (the manifest's resource names). Only their projects are written. Their calls to each other read the links of `values.local.json`; every other call and value comes from the environment (`-Values`, default `dev`).
- `-All` writes every project (with the same routing), `-Project "<repo>/<path pattern>"` a subset.
- `-Values <environment>` picks the environment for everything not run locally: `dev` (default), `local` (all local, falling back to dev for what it doesn't define).

## Start a local stack

DevHub starts, watches and stops stacks (below). By hand, run the project's AppHost with the same manifest (the `DEVHUB_*` lines and `aspire start` in the same PowerShell session or call):

```powershell
$env:DEVHUB_MANIFEST   = "$env:DEV_SECRETS_VALUES_DIR/projects/<key>/manifest.json"
$env:DEVHUB_VALUES_DIR = $env:DEV_SECRETS_VALUES_DIR

aspire start --apphost D:/Projects/AgentTools/DevHub/DevHub.AppHost --non-interactive --nologo
aspire resource <service> start --apphost D:/Projects/AgentTools/DevHub/DevHub.AppHost    # one call per service
aspire describe --apphost D:/Projects/AgentTools/DevHub/DevHub.AppHost                    # state and health
& "D:/Projects/AgentTools/DevHub/DevHub.AppHost/Scripts/state.ps1" -AppHost D:/Projects/AgentTools/DevHub/DevHub.AppHost    # the same, one line per resource
aspire logs <service> --tail 200 --apphost D:/Projects/AgentTools/DevHub/DevHub.AppHost
aspire resource <service> stop --apphost D:/Projects/AgentTools/DevHub/DevHub.AppHost     # every started service, before the AppHost
aspire stop --apphost D:/Projects/AgentTools/DevHub/DevHub.AppHost
```

Set before `aspire start`:

| Variable | Does |
|---|---|
| `DEVHUB_ENV` | The values environment of everything not run here; without it the manifest's `defaultEnvironment`. `local` reads `values.local.json` (local links and infrastructure). |
| `DEVHUB_REPOS` | `{"<repo>": "<folder>"}`: builds a repo from that checkout or worktree. The AppHost creates no worktree and switches no branch; DevHub's `branch` does that. |
| `DEVHUB_CONFIG` | A JSON file with the run's per-resource configuration, such as the workers below. |

1. Only the services you start run (and what they `dependsOn`); there is no list to pass to `aspire start`.
2. The manifest's hooks run around the build and the start (patches, dependency caches, worker configuration, the project's own).
3. Each service's configuration is resolved like `Use-DevSecrets.ps1` does and passed as **environment variables**: user secrets and other worktrees stay untouched.
4. A `configurable` service takes a per-run configuration. `workers` (a background host with the `worker-config` hook): its `workerConfigs.<Environment>.json` is written into the build output after the build with every worker off and the named ones on (`{"<service>": {"workers": {"<Worker>": {"RunAtStart": true, "Cron": "15"}}}}`), because such a host reads those files after user secrets and environment variables; without `workers` it runs no worker (on a shared database it would do the environment's own jobs). Stopping the service restores the file; if the AppHost ended first, run `D:/Projects/AgentTools/DevHub/hooks/Restore-WorkerConfig.ps1 -Resource <service>`.

- Ports are fixed: don't run a project by hand while DevHub runs it.
- Logs can hold secrets, and so can the dashboard link `aspire start` prints: don't paste them.

## Configuration UI

Open `http://127.0.0.1:47811/` while DevHub runs (`Start-DevHub.ps1`); sign in with the DevHub token (`dev-hub-token`, kept in that browser tab only).

| Tab | Shows |
|---|---|
| Stack | what runs (phase, owner, environment, apps with URLs, start output); "Aspire dashboard ↗" opens the project's Aspire dashboard signed in, from a link asked for per click (`GET /stack/dashboard`); start a chain of apps in an environment (optional branch, time limit), stop it, read an app's log (refresh every 5 s) |
| Apps | one page per app of `manifest.json`: Start (what it starts, port, ready when, depends on, environment, hooks; edit), Settings (its projects, added from the projects of `map.json` no app lists and taken off with their settings kept, and their settings from `map.json`: a named value or a call to another app's link), Calls (which apps it calls and which call it), Links (its `<app>-url`, `-key`, `-user`, `-connection` values per values file); add, delete |
| Values | the other values of `values.*.json`, a column per file, masked, with the apps that read them; Show / Copy reveal one value; add, replace, delete |
| Problems | `Use-DevSecrets.ps1 -All -Check` per values file (what a start would refuse), plus unused values and projects without an app; "Where" opens the app or the value |

Changes to apps and settings are made on a copy, checked by `Use-DevSecrets.ps1 -Check` on that copy (`DEV_SECRETS_STORE_DIR`) for every values file, and written only when they add no error; the files stay formatted as in git (apps and projects sorted, settings sorted case-insensitively). An app others call, or a project an app starts, can't be deleted. Secret changes:

- A delete is refused while a project, script or hook (`reads`) reads the value (an override in `values.local.json` may go: the dev value takes over). `dev-hub-token` is read-only here.
- Every write first keeps the old file in `<store>/backups/` (the newest 20 per file); keys are written sorted.

`GET /config/apps|dependencies|secrets|problems|choices`, `GET /config/launch-profiles?project=`, `GET|PUT|DELETE /config/secrets/{file}/{name}`, `PUT /config/apps/{name} {fields, isNew?}` (only the sent fields change, an empty one is removed, an unchanged save writes nothing; `isNew` refuses a taken name), `DELETE /config/apps/{name}`, `PUT /config/projects`, `DELETE /config/projects?project=`, `PUT /config/settings`, `DELETE /config/settings?project=&key=` (token required).

## DevHub (for PowerLoom)

```powershell
./Start-DevHub.ps1            # foreground, the store of DEV_SECRETS_VALUES_DIR; Ctrl+C stops DevHub and its stack
./Start-DevHub.ps1 -Store <folder>    # another dev-secrets store
```

PowerLoom's installer can run it instead (`PowerLoom/scripts/install.ps1` with `devhub` in `-Apps`): a scheduled task, `PowerLoom DevHub`, starts it without a window at logon. A PowerLoom update installs it the same way for an install that uses DevHub and has none running (PowerLoom's README, Updates). Its output goes to `<store>/stack/service/devhub.log` (one earlier log beside it; logs can hold secrets), and a start that fails is tried again three times, a minute apart. To restart it, for example after adding the first project (its stacks stop first):

```powershell
./Restart-DevHub.ps1
```

A store with no project folder is fine: DevHub runs, `GET /services` answers an empty list, and the other stack calls answer 409 with where to add `projects/<key>/manifest.json`. With two or more project folders set `DEV_SECRETS_PROJECT` (for the task: as a user environment variable).

PowerLoom's agents run in Docker and cannot run anything on this machine; DevHub runs one AppHost per project for them. The stack calls (start, stop, one service, switch, projects, checkouts) are described in `DevHub.AppHost/README.md`, "Run by DevHub".

| Call | Does |
|---|---|
| `GET /health` | no token |
| `GET /services` | runnable resources of `manifest.json` |
| `POST /stack {services, branch?, ttlMinutes?, ...}` | starts the project's AppHost and the services (202) |
| `GET /stack` | `phase` (idle, starting, ready, failed, stopping), services, last 200 lines of the start's output |
| `GET /stack/logs/{service}?lines=200&error=false` | tail of the service's log |
| `GET /stack/dashboard` | the Aspire dashboard's login URL, with its token, for DevHub's page and PowerLoom's DevHub tab; never in `GET /stack` or `/stacks` |
| `DELETE /stack` | stops the services, then the AppHost |
| `POST /repos/import?repo=&base=&sha=` | raw `git bundle` body of a branch only PowerLoom's runner cache has -> `{repo, sha, path}`; then `POST /stack` takes `sources: [{repo, sha}]`. 400 bad bundle or base, 404 unknown repo, 409 while a stack starts or stops, 413 over 256 MB |
| `GET /secrets/names` | the dev-secrets value names an agent may use (never the values, and never `dev-hub-token`, DevHub's own token) |
| `GET /secrets/value?name=` | one value: PowerLoom's runner types it into its browser or fills an `http_request` placeholder; never shown to an agent; 404 for `dev-hub-token` |
| `GET /secrets/redaction` | every value of 4+ characters but URLs: PowerLoom's browser replaces them in what it answers |

- Imported sources: `<stack>/sources/<repo>-<sha12>/{clone.git,tree}`, a bare clone that borrows the host repo's objects and a detached worktree the stack builds from. The host repo is only read; a base the host checkout lacks is fetched from its `origin` into DevHub's clone. An import is refused while a stack starts or stops, removes folders older than 1 hour that the running stack doesn't build from, and keeps its siblings (a branch over two repos); stopping the stack removes the whole folder (a locked file is left for the next import). Import, start and stop run one at a time.
- Listens on `127.0.0.1:47811` only; containers call `http://host.docker.internal:47811`.
- `Authorization: Bearer <token>`: the dev-secrets value `dev-hub-token`, created on the first run.
- A stack stops when `ttlMinutes` (default 60, max 240) runs out, and when DevHub stops.
- Logs and start output can hold secrets; whoever holds the token can read them.
- `POST /stack` takes an `owner` (PowerLoom: `powerloom-run-<id>`); `DELETE /stack?owner=` stops only that owner's or an unclaimed stack. Without `owner` (a person) it stops any.
- PowerLoom: Settings → DevHub (URL, token, Test DevHub, Open DevHub, the running stacks with "Aspire dashboard ↗") per vault, and the agent switch "DevHub (run services)"; the runner stops a run's stack when the run ends.
- The agents' browser is PowerLoom's own since 2026-10-30 (PowerLoom `docs/browser-service.md`): DevHub only starts the apps it browses and hands out the secrets it types. Recordings DevHub made before that stay in `<stack>/browser/`; nothing reads them any more, delete them by hand.

## Stale artefacts on this PC (Remove-StaleArtefacts.ps1)

PowerLoom's cleanup job runs inside Docker and cannot reach these; the script does, with the same buffers:

| Store | Goes when |
|---|---|
| `<stack>/*.log` and `<stack>/projects/<key>/*.log` (service logs, can hold secrets) | DevHub runs no stack there (no `devhub-desired.json`) and the file is older than `-LogDays` (7) |
| `PowerLoom/tools/audio-capture/home/recordings/<session>/*.wav` | the session was imported (its transcript exists, its inbox file is gone) `-RecordingDays` (7) ago; a session never handed over, after `-UntouchedRecordingDays` (30); transcripts and `models/` stay |
| `D:/Projects/<repo>-wt/<branch>` worktrees of AgentTools and the repos of every `cleanup.json` (or `-Repos`) | clean, pushed with nothing ahead, and the branch's PBI (`<type>/<id>-…`) closed or done ≥ `-WorktreeClosedDays` (14) in the backlog vault; dirty, local-only or no-PBI worktrees and `.claude/worktrees/*` are only listed |
| `%LOCALAPPDATA%/Temp/claude/*` (Claude Code scratch) | nothing in the folder was written for `-ScratchDays` (7) |

```powershell
./Remove-StaleArtefacts.ps1 -DryRun     # lists what would go, with sizes; nothing is removed
./Remove-StaleArtefacts.ps1             # removes it
```

Register it as a daily Windows scheduled task (run as your user, so git and the worktrees are yours):

```powershell
$action = New-ScheduledTaskAction -Execute "pwsh.exe" -Argument "-NoProfile -File D:\Projects\AgentTools\DevHub\Remove-StaleArtefacts.ps1"
$trigger = New-ScheduledTaskTrigger -Daily -At 03:30
Register-ScheduledTask -TaskName "PowerLoom stale artefacts" -Action $action -Trigger $trigger -Description "Removes stale local stack logs, meeting audio, closed-PBI worktrees and Claude scratch folders"
```

Selection rules live in `StaleArtefacts.Selection.ps1` (tests: `Tests/StaleArtefacts.Tests.ps1`, Pester).

## Routing references (map.json)

A call names the app and the part; the value is the app's link in an environment file:

| Reference | Reads | From |
|---|---|---|
| `@orders.url` | `orders-url` | `values.local.json` when orders runs in the stack (`-Local`), else the environment (`values.dev.json`) |
| `@billing.url-2` | `billing-url-2` | the same; `-2` is an app's second address |
| `@orders.key` in a project of orders | `orders-key` | always `values.local.json`: a project's own app is local (its inbound key) |

## Where things are stored

- User secrets: `%APPDATA%/Microsoft/UserSecrets/<UserSecretsId>/secrets.json`. Shared by every worktree of a project. Loaded only when the environment is `Development`, and overridden by environment variables (e.g. `launchSettings.json`).
- Each run overwrites the mapped keys and keeps the others (e.g. Aspire's). The first run saves `secrets.json.bak`.
- The script validates every selected project and value first and writes nothing if anything is missing.

## Add a value, key, project or service

- New secret: add the value to `values.dev.json` (and to `values.local.json` when it differs locally) and `"<config key>": "<value name>"` under the project in `map.json` (`:` for nesting).
- New call to another service: map the URL and key settings to `@<service>.url` and `@<service>.key`; the app's links `<service>-url` / `-key` must exist in `values.local.json` and in every environment.
- New project: give it a `UserSecretsId` (in the project or in `D:/Projects/Directory.Build.props`), add it to `map.json` and to its resource's `configProjects` in `manifest.json`.
- New runnable service: add its local link `<service>-url` to `values.local.json`, and in `manifest.json` add a `dotnet` resource (`repo`, `path`, `launchProfile`, `configProjects`, and `health.log` or `health.process` when it has no URL) with `consumesBus: true` when it takes messages from the local broker.
- Local infrastructure: override in `values.local.json`.

## Other local-only settings

| What | Where | Note |
|---|---|---|
| `UserSecretsId` for projects that have none | `D:/Projects/Directory.Build.props` | MSBuild imports it for every project under `D:/Projects` (incl. worktrees) unless a repo adds its own `Directory.Build.props`. |

A project's own settings and traps are in its folder (`README.md`, `dev-local-run.md`).

## Local code patches

```powershell
Use-LocalPatches                                                  # current checkout: apply (if needed) and hide from git
./Use-LocalPatches.ps1 -Repo D:/Projects/<repo>                   # a given checkout
./Use-LocalPatches.ps1 -Repo D:/Projects/<repo> -Release          # before pull / branch switch touching those files
```

- The patches come from `-PatchDir`, by default `patches/` of the project folder (`DEV_SECRETS_PROJECT`, or the only project there).
- A patch applies only to the checkout that has all its files; others are skipped.
- Patched files are marked `skip-worktree`: `git status` and `git add .` ignore them. The mark is per checkout, so run the script in each new worktree.
- If a pull or checkout says the file "would be overwritten", run with `-Release`, discard the file, pull, then run again.

## Agent skill

`skills/dev-local-run/SKILL.md` teaches agents to use this tool ("configure the web app for a local run", "these two services locally"); the project's names and traps are in its `dev-local-run.md`.

- Claude Code: link or copy the folder into `~/.claude/skills`.
- PowerLoom: `PowerLoom/docker-compose.yml` mounts `../DevHub/skills` read-only as `/app/DevHub/skills` and lists it in `SKILL_FOLDERS` (agent-runner and web). The containers don't see the project folder.
