# PowerLoom

Azure DevOps agent pipeline: a .NET backend (Wolverine, Postgres) that syncs PBIs, runs the pipeline and dispatches the
agents, a TypeScript agent runner and a Next.js web UI. Design and status: the `adoa` folder of the personal docs vault
(`D:/Claude/personal-projects/adoa`, entry `adoa-index`; the backend's notes are `adoa-wolverine-target`,
`adoa-backend-endpoints`, `adoa-backend-delivery`). The project was called adoa until 2026-10-11.

## Layout
| Path | Role |
|---|---|
| `src/PowerLoom.Api` | the executable: `Program.cs` only |
| `src/PowerLoom.Core` | features (vertical slices) and infrastructure; `[assembly: WolverineModule]`, `[assembly: JasperFxAssembly]` |
| `src/PowerLoom.Domain` | the pipeline's rules over the persistence model |
| `src/PowerLoom.Persistence` | EF Core model of the `public` schema (entities, one configuration per table, enums), migrations |
| `src/PowerLoom.Contracts` | messages and types shared across projects |
| `src/PowerLoom.AdoIntegration`, `src/PowerLoom.ConfluenceIntegration` | the Azure DevOps and Confluence libraries |
| `tests/PowerLoom.Api.Tests` | Alba + Testcontainers (one host and Postgres per run) |
| `apps/agent-runner` | runs one agent task at a time on `POST /runs` from the backend (which dispatches on the agents' schedules and Run now) and reports each run back; the Claude token from Settings → AI providers (`.env`'s `CLAUDE_CODE_OAUTH_TOKEN` as the fallback) and Codex's login in `agent-homes/codex` (mounted at `/codex-home`); skills read-only, docs vault writable for the tech-writer's merges |
| `apps/web` | Next.js UI (Backlog, PBI pages, Tasks, Agents, Settings, Vault) |
| `packages/*` | the TypeScript libraries the two apps share (`db`, `core`, `agents`, `notes`, `ado`, `confluence`, `attachments`, `vault`) |
| `skills/` | PowerLoom's own skills for agents (`powerloom-*`) |
| `templates/vault` | root files of a new vault (Settings → Add vault) |
| `tools/outlook-export` | the Outlook mail export for the `outlook` import source |
| `scripts/` | backup and restore, schema tooling |

The npm workspace root is the repository root (`AgentTools`) (with `AgentConfig`, `AgentRuntime`, `AgentUsage`); `Dockerfile.apps`
builds the TypeScript image from there, `Dockerfile` the backend from this folder.

## Run
First installation on a Windows PC with Docker Desktop, in the folder this repository was cloned into:
`pwsh scripts/install.ps1 -Vaults <vault path>,<vault path>` (full paths in one parent folder, paths with spaces in one
quoted value: `-Vaults "E:/My Vaults/a,E:/My Vaults/b"`; without `-Vaults` it asks;
optional `-ReposRoot`, `-SkillsPath`) (`.env`, folders, database volume, stack, vaults with their vault review schedule, the
"PowerLoom Updater" task; safe to run again).

Updating an existing install (an `.env`, the stack's containers or the database volume are there), no parameters:
```powershell
git pull
pwsh scripts/install.ps1
```
It reuses the vaults (those of the running PowerLoom, else of its database, else the folders in `VAULTS_ROOT` that
look like vaults, minus `VAULTS_EXCLUDE`; the first that answers decides, and it says which), keeps the branch, registers the "PowerLoom Updater" task when it is missing
and runs the AI providers step only while PowerLoom says no provider is connected (a provider parameter always runs it;
when PowerLoom can't tell, the next steps say so). After that, updates come from the **Update** button.
An install found only by its containers or its database volume, with no `.env`, can't name its vaults: pass `-Vaults`.
`-Vaults a,b` and `-Vaults "a,b"` both work, from `pwsh scripts/install.ps1` and from a PowerShell prompt
(`.\scripts\install.ps1`); a value without a parameter name (a second path after a space) stops the script.
An `.env` that an earlier, failed run of `install.ps1` already gave a service token (`POWERLOOM_SERVICE_TOKEN`) and
chat-history paths keeps working: main's stack doesn't read the token, and the paths stay as they are.

On a first install, its last step,
`scripts/Set-AiProviders.ps1`, optionally sets the AI providers through the API: the Claude token, Connect Codex, the
chat app (`-ClaudeToken`, `-ConnectCodex`, `-ChatApp`, `-SkipProviders`; run it alone any time; a connected provider is
left as it is). By hand:
```bash
cp .env.example .env               # passwords, paths (the Claude token goes in Settings → AI providers)
docker volume create adoa_pgdata   # first time only; external, so `compose down -v` can't delete it (the name predates the rename)
docker compose up -d --build
```
- Web UI: http://localhost:3100 (`WEB_PORT`); backend: http://127.0.0.1:5180 (`POWERLOOM_PORT`, `/health`, `/openapi/v1.json`).
- Local diagnostics: standalone Aspire Dashboard receives logs, metrics and traces through the existing OpenTelemetry
  exporter. Enable the `observability` profile and exporter in `.env` (see `.env.example`); UI: `TELEMETRY_PORT` (3200).
  The next `scripts/deploy-web.ps1` starts it (a deploy starts every enabled service that has no container).
  Its telemetry volume survives restarts, with limits of 10,000 logs, 5,000 traces and 1,000 metrics. It replaces the
  Prometheus rate charts; business charts and health checks use PowerLoom's own data.
- Dashboard → Application has native request-rate, average response-time and process-memory charts for the backend API.
  One-minute totals are kept in Postgres for 24 hours and displayed in five-minute intervals, even with telemetry export
  off. History survives API restarts; gaps mean no observations, latency is weighted by request count and memory is the
  highest sampled working set per interval. Collection starts on deployment, without historical backfill.
- MCP inspection: `performance_read` reads that native history (1–24 hours); `telemetry_logs`, `traces_list` and
  `trace_get` inspect Aspire through the backend's fixed internal address. All four are read-only and bounded;
  Aspire tools report disabled/unavailable explicitly and never start a container. `truncated` marks partial results,
  text/attributes are abbreviated, and time/text/duration filters apply to a bounded recent scan. Existing `logs_read`
  and `run_events` remain independent of Aspire. `TELEMETRY_API_KEY` optionally authenticates inspection of a secured
  external Aspire service; this stack's existing local-only anonymous diagnostics configuration is unchanged.
- Upgrade from `otel-lgtm` through `pwsh scripts/deploy-web.ps1 -WithApi`: the deploy replaces the old container on the
  same local port, preserves its historical `adoa_otel-data` volume and keeps old endpoint/port settings compatible.
  The viewer is switched before any app restart: if it fails, the old container is restored and the app rollout stops.
  The old history is not imported into Aspire.
- DB on `127.0.0.1:${DB_PORT}` (default 5442). ADO org/project/team/user and tokens live in the DB, per vault (Settings).
- Settings → AI providers, one for the whole PowerLoom (global `config` rows): the Claude token (`claudeToken`; without it
  the agent-runner uses `CLAUDE_CODE_OAUTH_TOKEN` from `.env` and reports that at start-up as `claudeEnvToken`) and the
  chat app "Continue with …" opens (`chatApp`; else `CONTINUE_LAUNCHER`, else Claude). An agent whose provider isn't
  connected is blocked at once with "Connect <provider> in Settings → AI providers"; the Agents page offers only
  connected providers' models.
- Codex (provider `openai-codex`, the ChatGPT plan): **Connect Codex** in Settings → AI providers has the agent-runner run
  `codex login --device-auth` in `PowerLoom/agent-homes/codex` (git-ignored, created by the install script, mounted at
  `/codex-home`; never your `~/.codex`) and shows the link and code. Switch on "Device code authorization" in ChatGPT →
  Settings → Security first. Fallback: upload an `auth.json` from a PC where `codex login` worked. Disconnect removes the
  login. Codex is connected while that file is there. Its built-in tools can't all be switched off: runs use a read-only
  sandbox and the trace shows every built-in step. The chat app can be Codex once it is connected; each vault gets both
  MCP entries (`.mcp.json` for Claude Code, `.codex/config.toml` for Codex), and "Configure with Codex" also copies
  `~/.claude/CLAUDE.md` into `~/.codex/AGENTS.md` and `~/.claude/skills` into `~/.agents/skills`, asking before
  overwriting.
- Rebuild only after checking `agent_run` for a run without `ended_at`.

## Continue in an existing chat
- **Continue with …** on a PBI, item or review offers **New chat** / **Existing chat**, with title/folder search and
  the current project's conversations first. Configure/import still start a new chat.
- Codex opens the selected conversation with the handoff prompt prefilled. Claude copies the prompt, shows
  “Prompt copied. Paste it into the selected Claude chat.”, then opens the selected local Code session.
  If copying fails, the prompt stays visible for manual copying or retry. No message is sent automatically.
- Choosing another chat preserves the item's existing handoff note; a missing note is created once.
- New installs discover desktop histories automatically. For an existing install, run
  `pwsh scripts/Set-DesktopChatHistory.ps1` from this folder before recreating the backend. It sets the three
  `*_DESKTOP_*_PATH` values in `.env`; existing custom paths are retained. Optional `-CodexHistory <home>` and
  `-ClaudeSessions <folder>` override discovery. The mounts are read-only and exclude login files.
- Catalog sources: Claude Desktop's `claude-code-sessions` metadata and Codex's active `sessions` headers plus
  `session_index.jsonl`. Archived and delegated conversations are excluded; user-created forks stay selectable.
  An app update that changes its metadata/link formats may need a reader update.

## Backups
- `backup` service: one `pg_dump` at start, then daily at `BACKUP_CRON` (UTC) into `BACKUP_PATH` (default `./backups`); keeps `BACKUP_KEEP_DAYS` (14).
- Restore: `docker compose stop powerloom agent-runner web`, then `docker compose run --rm backup sh /scripts/restore.sh /backups/<file>.dump`, then `docker compose start powerloom agent-runner web`.

## Updates
PowerLoom updates itself from the `release` branch (user decision 2026-11-27). Publishing an update means pushing
(or fast-forwarding) `release`; development stays on `main` and feature branches.
- **Trust:** whoever can push `release` runs code on every PowerLoom that follows it. Limit who can push it; with
  `Register-UpdateTask.ps1 -VerifySignatures` the updater takes only commits signed with a key the PC's git trusts.
- The "PowerLoom Updater" Windows scheduled task (`scripts/Register-UpdateTask.ps1`, added by `install.ps1` unless
  `-SkipUpdateTask`; `-IntervalMinutes`, default 15; `-Remove`) runs `scripts/Update-PowerLoom.ps1` as the signed-in
  user, without a window (`conhost --headless`). It fetches `release` and reports to PowerLoom
  (`PUT /api/update/check`) how many commits the checkout is behind, or why the check failed.
- Only the updater reports checks and progress: it sends `.env`'s `UPDATER_TOKEN`, which only the API container gets
  (`Updates__Token`). `install.ps1` and `Register-UpdateTask.ps1` generate it; the API reads it when it is recreated.
  `Register-UpdateTask.ps1 -RotateToken` replaces a leaked one (then recreate the API: `deploy-web.ps1 -WithApi -WithRunner`).
- The web shows a popup in the bottom-right corner with the new commits. **Update** asks for the update (a server
  action, so another site's page can't); **Later** hides it until a newer release commit. Checks that have failed for
  an hour (no network, a revoked sign-in) show as such, until Later.
- The task's next check fast-forwards the checkout, builds the images (`deploy-web.ps1 -BuildOnly`), then recreates
  the containers (`-SkipBuild -WaitForRuns`): no new agent run starts, the runs in progress finish (up to 4 hours,
  `-WaitMinutes`), then the API, web, MCP server and runner are recreated. The popup follows it through the restart
  and offers Reload; when PowerLoom stays away for 10 minutes it says so.
- The Skills page's edits (`skills/`, a writable mount of the checkout) are never moved. The images ship the commit's
  own skills from git (`deploy-web.ps1` and `install.ps1` export them with `git archive` as the build's
  `shipped-skills` context), so an edit or a skill made on the page never counts as shipped. The fast-forward keeps
  every edit the release doesn't touch; when the release changes, adds or deletes a file that was edited there, the
  update stops before changing anything and names those files: keep a copy of the edit, restore the skill's shipped
  text on its page, and update again.
- A plain `docker compose build` or `up --build` has no `SHIPPED_SKILLS_CONTEXT` and ships the skills folder as it is,
  edits included: deploy with `scripts/deploy-web.ps1`, or set `SHIPPED_SKILLS_CONTEXT` to a folder holding the commit's
  `skills/`. Each image records where its skills came from (`.shipped-from-git`): the first start on skills from git
  after one built from the folder keeps every local edit, since that build may have recorded the edit as shipped, and
  keeps the shipped text as a revision on the skill's page instead.
- Any other local change to tracked files blocks the update. A checkout on `release` or on `main` is checked against
  `release`; any other (a developer's) is skipped. Updating a checkout on `main` switches it to a local `release` at
  the release's commit, tracking `origin/release` (`main` needn't be its ancestor and stays where it was); a failed
  update switches back to `main` at its old commit.
- A failed update (`-RollbackOnFailure`): before building, the images the containers run are tagged
  `<image>:previous` and listed with their ids in `logs/previous-images.json`; when a step fails, exactly those are
  tagged back and whatever was recreated is recreated on them, the checkout moves back to that commit, and the popup
  shows the reason with Try again. A database the new API already migrated stays migrated: the old API runs on it while
  migrations only add, and a failure names the release's migrations that drop, rename or alter (restore the latest
  backup if the old version doesn't start). The Skills page's edits survive the rollback too: the release touched none
  of them, so the old API finds every shipped skill as it left it. Each update writes `logs/update-<time>.log`.
- An update cut off by a restart, a logoff or the task's 6-hour limit: `logs/update-pending.json`, written before
  anything changes, tells the next check to move the checkout back, put back the saved images (recreating only the
  containers that already ran the new ones), report the update as failed, and offer it again.
- A deployment killed while it held the runner's lease would leave the runner refusing jobs: once the lease is held,
  `logs/deployment-lease.json` records its owner, and the next deployment or check releases it when that process is
  gone. While it still runs, another deployment refuses to start.
- Troubleshooting: if `logs/` is deleted while a rollback waits for the runner, every deploy fails with "Runner
  maintenance was not acquired" and the runner takes no job. With no deployment running, clear it by hand:
  `docker compose exec agent-runner rm /agent-sessions/.deployment-maintenance.json`.
- The containers get no git or Docker access: the task does both on the host. State: the `update` config row.
- New installs: `install.ps1` switches a fresh clone (the remote's default branch, no local changes) to `release`
  before it builds anything and carries on with the release's own install script, with the same vaults. Any other
  branch is kept, and the registration warns that the updater skips it; so does a remote without `release`.
- An existing install, once per PC that runs PowerLoom: `git pull`, then `pwsh scripts/install.ps1` (no parameters). It
  keeps the checkout's branch (`main` stays `main`), gives `.env` its `UPDATER_TOKEN` before the stack is built and
  registers the task when it is missing (one that runs this checkout's script keeps its settings, another checkout's
  is replaced). Later updates come from the popup:
  **Update** moves a checkout on `main` to `release`.
- Each PC's Windows user needs git access to the remote (saved credentials for a private repo) and must stay signed in:
  the task runs as that user.

## Backend commands (`dotnet run --project src/PowerLoom.Api -- <command>`)
| Command | Does |
|---|---|
| `describe` | Wolverine's endpoints, queues and handlers |
| `codegen write` | writes Wolverine's handler code to `src/PowerLoom.Api/Internal/Generated` (the Docker build does this; no database needed) |
| `openapi-write ../../openapi/PowerLoom.Api.json` | writes the OpenAPI document; then `npm run openapi -w @powerloom/web` regenerates the web's typed client |

Settings come from the environment (they override `appsettings.Development.json`): `ConnectionStrings__PowerLoom`,
`Vaults__Root`, optionally `OTEL_EXPORTER_OTLP_ENDPOINT`. Run locally with `dotnet run --project src/PowerLoom.Api`.

## Schema
The backend owns the `public` schema through EF Core migrations, applied at start (`DatabaseMigrator`); drizzle's
`packages/db/drizzle` is frozen history.

```bash
dotnet tool run dotnet-ef migrations add <Name> --project src/PowerLoom.Persistence --startup-project src/PowerLoom.Persistence --output-dir Migrations
```

To check a migration against a live database, apply the migrations to a scratch database and diff
`pg_dump --schema-only -n public` of both through `scripts/normalize-schema-dump.py`.

## Sandbox for coding runs
A run's builds and tests happen only in its sandbox (`apps/sandbox`): a container with no network, on a copy of the
run's worktree. The run's own shell refuses them, except that a build or test command it is given (the vault's
`repoCommands`, or one starting with `dotnet build|test|restore`, `npm test`, `npm run build|test`, alone or with `cd`
and output filters such as `| tail`) is run in the sandbox on a fresh sync of the worktree and comes back as that
command's result: exit code, output, and when the output was cut, its failed tests and compiler errors. So GSD's executor
and verifier sub-agents build and test with their plain Bash tool; the orchestrator also has `sandbox_sync` and
`run_command`. Packages come from the vault's package cache, a Docker volume `sandbox_restore` fills through the egress
proxy and every command reads offline (NuGet's only source is the cache, npm runs offline).

To prepare a host and a vault:
1. Build the image: `docker build -t powerloom-sandbox - < Dockerfile.sandbox` (.NET SDKs 10 and 9 with runtime 8,
   Node 24, Deno, Python 3, PowerShell 7). It is the catalogue's `general` image (`sandbox-images.json`); a vault that
   needs other toolchains builds an image `FROM` it and adds an entry there.
2. `.env`: `sandbox` in `COMPOSE_PROFILES`, `SANDBOX_URL=http://sandbox:3300`, `SANDBOX_TOKEN` and `SANDBOX_PROXY_SECRET`
   (long random values), then `docker compose up -d`. Without the proxy secret every restore gets the fixed host list
   `SANDBOX_PACKAGE_HOSTS` instead of its vault's.
3. Settings → Data access → Sandbox (or the MCP tool `sandbox_saveSettings`; `settings_get` lists them): the image
   (empty = `general`) and the package hosts (default `api.nuget.org`, `registry.npmjs.org`): names, `*.example.com` for
   every host under it, or `*` inside a label; a host a feed redirects downloads to (a CDN, a blob storage) needs its own
   entry. The vault's own Azure DevOps feeds are signed in with its Azure DevOps token and need no entry. Stored as the
   vault setting `sandbox`.
4. Private feeds of other organizations or with a token of their own: the MCP tools `sandbox_savePackageFeed` (URL, or
   a prefix covering several feeds; optional user name; a PAT with Packaging (read)) and `sandbox_removePackageFeed`;
   `settings_get` lists the feeds without their tokens. A source of the repo's `nuget.config` (or `.npmrc`) under the
   URL gets the sign-in, during restores only; the feed's hosts (for Azure Artifacts also its blob storage) join the
   vault's package hosts. The token goes to the restore container as a NuGet credential variable, never into an image, a
   sandbox command, a log or a tool's answer. Stored as the vault setting `packageFeeds`,
   `{"feeds": [{"url", "username", "token"}]}`.
5. Build and test commands: Settings → Repositories, under each repo's row (or the MCP tool `repo_saveCommands`;
   `settings_get` lists them). The shell sends any of them (also with more arguments) to the sandbox. Each is a
   single command or `cd <folder> && <command>`: a compound isn't routed, so saving one is refused. Stored as the vault setting
   `repoCommands`.
6. Agents page: switch on the agent's Sandbox integration.

The cache volume is `powerloom-packages-<vault>-<hash>` (label `powerloom.package-cache`); it outlives the sandboxes so
a vault's next run builds without fetching again, and restores into it take turns. Remove it with `docker volume rm` to
start the cache over. A package a repo doesn't reference yet is fetched with `sandbox_restore`'s `packages` (the restore
runs `dotnet add package`); `run_command` refuses `dotnet add package`, having no network.

## PBI import
The PBI sync (Settings import schedule, default every 5 min, or **Import now** on the Backlog) reads every import source
(`src/PowerLoom.Core/Features/ImportSources`), syncs the PBIs each item links and prepares the new ones. Both sources read
folders under `IMPORT_INBOX_PATH` (default `./import-inbox`); read files are deleted, unusable ones move to `failed/` with a
`.reason.txt`. Write `<name>.json.tmp`, then rename to `.json`.
- `outlook`: `import-inbox/outlook/*.json`, mails written by `tools/outlook-export` (classic Outlook, Inbox by subject).
- `inbox`: `import-inbox/*.json`, a ready request from any tool: `source`, `sourceRef`, optional `title`, `from`, `occurredAt`, and `adoIds` and/or `html` / `text` with ADO work item links; `prepare` defaults to true.

## Local development
```bash
npm install                        # in the repository root
npm run powerloom:dev:web          # needs DATABASE_URL, POWERLOOM_URL in env
```

## Notes
- The TypeScript image sets `NODE_OPTIONS=--no-network-family-autoselection`: Node's connection racing times out on this Docker network (npm ETIMEDOUT).
- Only `agent-runner` builds the `powerloom-app` image; `web` reuses it.
- Upgrades: system agents run on what the code ships. At start, a stored system agent keeps its switch, schedule, model and effort, limits, budgets, options and integrations; its name, description, prompt, skills and pipeline take the shipped values whenever the code changed them since the last start (`AgentConfig/src/shippedFields.ts`, record `definition.shipped`), keeping skills the user added. The shared framework works the same (`shippedFramework`), and so do PowerLoom's own skills: the API image carries them in `/shipped-skills` and `ShippedSkillsRefresher` writes a changed one into the skills folder, keeping an edited text as a revision (config `skills:shipped`). Agents made in the UI keep everything.
- The PBI notes' region markers (`<!-- adoa:begin … -->`) keep their name: they are the file format of every rendered note.
- `apps/agent-runner/src/GsdWorktreePreparer.ts` prepares a per-PBI git worktree before the first GSD command (not wired into a run yet): creates `.planning/` (without it `gsd-tools.cjs` remaps to the main checkout), sets `commit_docs: false` in `.planning/config.json` (existing keys kept), appends `.planning/` and `.claude/` to the git exclude file, installs `@opengsd/gsd-core` 1.19.0 locally, and sets the run's commit identity with `git config --worktree`. The exclude file is `git rev-parse --git-path info/exclude`, which in a linked worktree is the main repo's `info/exclude`, shared by all its worktrees; `.gitignore` is never edited. The installer writes hooks and permissions to `.claude/settings.local.json`, so the run must use `settingSources: ["project", "local"]`.
- Hand-off (v1, 2026-10-28): every agent hands work on with `hand_off` (`packages/agents/src/handoff`): it creates the target item (agent task, human task, question), a `handoff` row (intent `continue` | `ask` | `review` | `return`, gate `approve` | `answer` | `none`, package body and refs) and the dependency. `create_task` only creates agent work nothing waits for. `packages/core/src/handoffs/renderHandoff.ts` renders the receiving agent's first block, the human task body and the Continue note's "Hand-off" section; `settleTask` ends a run by its hand-offs' intents; the dispatcher blocks a task whose gated dependency closed without `approve` (or without an answer) (`src/PowerLoom.Domain/Tasks/HandoffGates.cs`).

## Demonstration
See [Demonstration agent](docs/demonstrations.md) for local/remote tasks, screenshots, portable Confluence handoffs and rollout.
