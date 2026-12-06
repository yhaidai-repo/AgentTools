# PowerLoom

Azure DevOps agent pipeline: a .NET backend (Wolverine, Postgres) that syncs PBIs, runs the pipeline and dispatches the
agents, a TypeScript agent runner and a Next.js web UI. Design and status: the `powerloom` folder of the personal docs vault
(`D:/Claude/personal-projects/powerloom`, entry `powerloom-index`; the backend's notes are `powerloom-wolverine-target`,
`powerloom-backend-endpoints`, `powerloom-backend-delivery`). The project was called adoa until 2026-10-11; its notes were renamed on 2026-12-06.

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
| `apps/agent-runner` | runs the agent tasks the backend starts with `POST /runs` (it dispatches on the agents' schedules and Run now), up to the Parallel runs setting at once (Settings → Agents, 1 to 4, read at every start with no restart; `RUNNER_MAX_PARALLEL_RUNS` is its default, 1: one task at a time; runs on one repo and branch take turns; the dispatch reads the free slots from `/health`, so claimed tasks don't queue on busy retries; parallel runs share the daily budgets through a per-run reservation and take turns on a vault's DevHub; a running task may lend a free slot to an agent session it started with another agent: `docs/agent-sessions.md`), and reports each run back; the Claude token from Settings → AI providers (`.env`'s `CLAUDE_CODE_OAUTH_TOKEN` as the fallback) and Codex's login in `agent-homes/codex` (mounted at `/codex-home`); skills read-only, docs vault writable for the tech-writer's merges |
| `apps/web` | the Management app, a Next.js UI (Dashboard, Backlog, PBI pages, Tasks, Reviews, Agents with each agent's Config page, Vault); the old `/settings` paths redirect to the Configuration app |
| `apps/config` | the Configuration app, a Next.js UI: every tab of Settings (integrations, sync, repositories, data access, DevHub, shared agent settings, AI providers) and adding and removing vaults ([README](apps/config/README.md)) |
| `apps/flow` | the Flow app, a Next.js agent-workflow canvas ([README](apps/flow/README.md)) |
| `packages/*` | the TypeScript libraries the apps share (`db`, `core`, `agents`, `notes`, `ado`, `confluence`, `attachments`, `vault`, `ui`) |
| `skills/` | PowerLoom's own skills for agents (`powerloom-*`) |
| `templates/vault` | root files of a new vault and the example action under `actions/` (Settings → Add vault) |
| `scripts/` | backup and restore, schema tooling |

The npm workspace root is the repository root (`AgentTools`) (with `AgentConfig`, `AgentRuntime`, `AgentUsage`); `Dockerfile.apps`
builds the TypeScript image from there (with git, PowerShell 7, and Deno with the esbuild its `deno bundle` needs, in
`POWERLOOM_DENO_CACHE`), `Dockerfile` the backend from this folder.

## Run
First installation on a Windows PC with Docker Desktop, in the folder this repository was cloned into:
`pwsh scripts/install.ps1 -Vaults <vault path>,<vault path>` (full paths in one parent folder, paths with spaces in one
quoted value: `-Vaults "E:/My Vaults/a,E:/My Vaults/b"`; without `-Vaults` it asks;
optional `-ReposRoot`, `-SkillsPath`, `-Apps`, `-ChooseApps`, `-DevSecretsStore`; without `-SkillsPath` it asks for your skills folder) (`.env`, folders, database volume, stack, vaults with their vault review schedule, the
"PowerLoom Updater" task; safe to run again).

Updating an existing install (an `.env`, the stack's containers or the database volume are there), no parameters:
```powershell
git pull
pwsh scripts/install.ps1
```
It reuses the vaults (those of the running PowerLoom, else of its database, else the folders in `VAULTS_ROOT` that
look like vaults, minus `VAULTS_EXCLUDE`; the first that answers decides, and it says which), keeps the branch and its apps choice (an `.env` from before the choice gets every app; `-Apps` changes it; it asks only about an app or option that is new since the install last chose, never again about one it was asked about), registers the "PowerLoom Updater" task when it is missing
and runs the AI providers step only while PowerLoom says no provider is connected (a provider parameter always runs it;
when PowerLoom can't tell, the next steps say so). After that, updates come from the **Update** button.
An install found only by its containers or its database volume, with no `.env`, can't name its vaults: pass `-Vaults`.
`-Vaults a,b` and `-Vaults "a,b"` both work, from `pwsh scripts/install.ps1` and from a PowerShell prompt
(`.\scripts\install.ps1`); a value without a parameter name (a second path after a space) stops the script.
An `.env` that an earlier, failed run of `install.ps1` already gave a service token (`POWERLOOM_SERVICE_TOKEN`) and
chat-history paths keeps working: the API uses that token, and the paths stay as they are.
`POWERLOOM_TIME_ZONE` in `.env` is this PC's IANA time zone (e.g. `Asia/Bangkok`): `install.ps1` and every `deploy-web.ps1` write it from Windows' own zone while it is empty and never replace one you set; it is the zone of a vault whose Work hours were not chosen, and so of its cleanup, vault review and every task schedule and flow Schedule trigger (UTC when empty).

On a first install, its last step,
`scripts/Set-AiProviders.ps1`, optionally sets the AI providers through the API: the Claude token, Connect Codex, the
chat app (`-ClaudeToken`, `-ConnectCodex`, `-ChatApp`, `-SkipProviders`; run it alone any time; a connected provider is
left as it is). By hand:
```bash
cp .env.example .env               # passwords, paths, the apps in COMPOSE_PROFILES (the Claude token goes in Settings → AI providers)
docker volume create adoa_pgdata   # first time only; external, so `compose down -v` can't delete it (the name predates the rename)
docker volume create adoa_repo-cache   # first time only; the agents' repository cache, external too
docker compose up -d --build
```
- Management UI (web): http://localhost:3100 (`WEB_PORT`); Flow: http://127.0.0.1:3120 (`FLOW_PORT`); Configuration (Settings, vaults): http://127.0.0.1:3130/settings (`CONFIG_PORT`); backend: http://127.0.0.1:5180 (`POWERLOOM_PORT`, `/health`, `/openapi/v1.json`). Those are the apps installed by default; the next section says how to choose.
- Choosing what to install (user decision 2026-11-08): the API (`powerloom`), the database and the agent-runner are always
  installed. Everything else is a compose profile, saved as `COMPOSE_PROFILES` in `.env`, except DevHub, which runs on
  the PC:

  | Profile | Installs |
  |---|---|
  | `management` | the Management app (`web`) |
  | `flow` | the Flow app |
  | `config` | the Configuration app |
  | `mcp` | the MCP server |
  | `sandbox`, `browser`, `observability` | the optional services below (README: Sandbox for coding runs, Browser for agents) |
  | `searxng` | SearXNG, the web search behind `search_web` (below) |
  | `devhub` (no profile) | DevHub on this PC (below: DevHub) |

  Configuration (`config`), SearXNG, DevHub and observability (telemetry) are all optional (user decision 2026-12-01: at least one
  of the four apps is required, nothing else is). A first install of `scripts/install.ps1` asks with a numbered checklist, the current choice marked (Enter keeps it, `1,3`
  installs the first and third); an existing install keeps the choice saved in `.env` and asks only about the choices that are
  new to it (one from before the choice gets every app). To add or remove an app later: `pwsh scripts/install.ps1 -ChooseApps`
  shows the checklist on an existing install too (Enter keeps what is marked); Configuration's footer says so on every page.
  It also takes `-Apps management,flow,config,mcp,sandbox,browser,observability,searxng,devhub` and does not ask. At least one of the
  four apps is required (a headless install is `-Apps mcp`). It saves the choice before the stack starts, fills in the `.env`
  values an option needs when it is chosen (address, generated tokens), and removes the containers of apps you dropped; run
  it again with `-Apps` or `-ChooseApps` to change the choice (the data stays: one database). The installed apps' addresses are shown at the end, and
  the next steps name only those: without Configuration they point to `scripts/Set-AiProviders.ps1`, the MCP tools, or a
  rerun with `config`.
  An `.env` from before the choice names no app, which means every app: `install.ps1` and `scripts/deploy-web.ps1` add
  `management,flow,config,mcp` to `COMPOSE_PROFILES` first, so an existing install keeps all its apps. By hand (`cp .env.example
  .env`), name the apps you want in `COMPOSE_PROFILES`; a plain `docker compose up -d` with none starts only the three
  always installed services. `WEB_URL`, `FLOW_URL`, `CONFIG_URL` and `MCP_URL` (unset = the local address) are what the apps
  link to each other with; the installer sets one empty for an app that isn't installed, which hides that app's header link
  (and Management's old `/settings` address then shows a short note instead of redirecting). The flow dev stack
  (`docker-compose.flowdev.yml`, `.env.flowdev.example`) keeps every app.
- **What the install was asked** (`INSTALL_CHOICES_OFFERED` in `.env`, user decision 2026-12-01): the install records every choice it
  has put to the user, written by `install.ps1` (when it asked or took `-Apps`) and by the updater once an update that offered
  choices worked; so an update asks only about a choice that is not listed (one the install has is offered ticked), and a choice answered, ticked or
  not, is never asked again. The choices are data, `scripts/install-choices.json` (name, kind, title, address, secrets), read
  by `Deployment.Apps.ps1`; the updater reads the release's copy with `git show`, so nothing parses a script. An `.env` from
  before the record gets it once, from the next `deploy-web.ps1` or `install.ps1` (`Update-LegacyChoices`): every choice but
  `searxng` and `devhub` counts as offered, `searxng` (which ran in every install before it was a choice) is switched on and
  stays running until the user decides; both are new (user decision 2026-12-01), offered at the next update or install, ticked when installed.
- SearXNG (`searxng`, user decision 2026-12-01) is the compose profile `searxng`; its address is `SEARXNG_URL` (the
  agent-runner and the MCP server read it): set but empty means it is not installed, unset (an `.env` from before the choice)
  means it runs. With it off, Configuration → Agents → Web search can still be switched on, but `search_web` then answers "SearXNG
  isn't installed on this PowerLoom" with the command to add it (`install.ps1 -ChooseApps`), and the agent uses its own search; if
  Web search points at another SearXNG address, that address is used as before. The container is removed when it is dropped.
- DevHub (`devhub`, user decision 2026-11-27; the tool is `../DevHub`, README there): needs the .NET SDK. `install.ps1`
  builds it, registers the scheduled task `PowerLoom DevHub` (current user, at logon, no window) and starts it through
  that task. Its dev-secrets store is `-DevSecretsStore`, else the one that exists (`DEV_SECRETS_VALUES_DIR`, the last
  run's, or a `dev-secrets` folder beside the repository), else a new empty one at a folder it asks for; it sets
  `DEV_SECRETS_VALUES_DIR` for your account to that store, which DevHub and its scripts need (they have no default folder;
  removing `devhub` keeps the variable); a new store's access is limited to you, SYSTEM and Administrators; a store
  inside the repos folder, which the containers mount, is used only after you type `yes` or pass
  `-AllowStoreInReposRoot` (better: move it outside); the default is outside the repos folder the
  containers mount (`<repository's grandparent>/dev-secrets`, else `~/.powerloom/dev-secrets`). It writes `DEVHUB_URL`,
  `DEVHUB_TOKEN` and `DEVHUB_STORE` into `.env`. The address and token are PowerLoom's default DevHub: a vault that saved
  no URL or token of its own uses them, with DevHub on unless the vault switched it off; Configuration → DevHub overrides
  or switches it off per vault, and agents still need their DevHub switch. `DEVHUB_INSTALLED` marks the installer's
  DevHub (a URL and token written by hand are a default too, and stay). A rerun with `devhub` leaves an unchanged, running
  DevHub alone; when its task, store, token or sources changed it rebuilds and restarts it, asking first while stacks run
  (`-AllowDevHubRestart`: no question). A run without it stops DevHub, removes the task and the `.env` default, and keeps
  the store. An update or a `deploy-web.ps1` installs it for an install that uses DevHub, and an update installs it when the
  user ticked it in the popup (see Updates).
- `scripts/deploy-web.ps1` rebuilds the shared app image and recreates only the installed apps' containers (`-WithApi` and
  `-WithRunner` as before), and removes the containers of apps that are no longer installed. `-WithRunner` also rebuilds and
  recreates the sandbox, its egress proxy, the browser and its egress proxy (they run the app image, or the browser's own),
  under the same guard (no agent run in progress; recreating the sandbox removes the runs' sandboxes), and builds the sandbox image
  when it is missing. Before recreating anything the guard also counts the open chat sandboxes and browser sessions (read from
  those two services), which the run guard skips because a chat reports its end later: with any open it refuses and lists them,
  unless `-Force`. `-ComposeArgs -p,<project>,-f,<file>,--env-file,<file>` passes the options another stack needs to every
  compose command the script runs, the one that reads the runs in progress (`docker compose exec db`) included.
  Before it builds anything it checks the checkout: the API, runner and app containers must come from this checkout (their compose working folder),
  or the deploy is refused; the bind mounts this checkout's compose file changes are listed and applied, with no switch needed.
- Image names carry the compose project and a tag: `${COMPOSE_PROJECT_NAME}-app:${IMAGE_TAG:-dev}`. The tag defaults to `dev`; only
  `scripts/deploy-web.ps1` (`-ImageTag`, default `live`) and `install.ps1` set `IMAGE_TAG=live`, so the live stack runs
  `powerloom-app:live`, `powerloom-browser:live`, `powerloom-sandbox:live` and `powerloom-powerloom:live`, and a `docker compose build`
  in any other worktree, even with the live `.env` and project, makes `powerloom-app:dev` and never retags those. The dev stack
  (project `powerloom-flowdev`) has `powerloom-flowdev-app:dev` and so on. A manual compose command against the live stack that
  recreates containers needs `IMAGE_TAG=live` too; `ps`, `logs` and `exec` don't. The repository cache is the external volume `${REPO_CACHE_VOLUME:-adoa_repo-cache}` (create it once, like
  the database volume), the one variable the runner's mount and the sandbox's worktree mounts share.
- Local diagnostics: standalone Aspire Dashboard receives logs, metrics and traces through the existing OpenTelemetry
  exporter. Enable the `observability` profile and exporter in `.env` (see `.env.example`); UI: `TELEMETRY_PORT` (3200).
  The next `scripts/deploy-web.ps1` starts it (a deploy starts every enabled service that has no container).
  Its telemetry volume survives restarts, with limits of 10,000 logs, 5,000 traces and 1,000 metrics. It replaces the
  Prometheus rate charts; business charts and health checks use PowerLoom's own data.
- Dashboard → Application has native request-rate, average response-time, memory and CPU charts for every service
  (KI-038): the API measures itself; Management, Flow, Configuration, MCP, the agent-runner and the sandbox service run
  `@powerloom/metrics`, which times their HTTP requests (Node's `http.server.request.start` channel), reads their
  container's cgroup and posts the minutes to `POST /api/status/performance/samples` (service token). The sandbox service
  shows memory and CPU only (its requests last as long as the commands they run) and also reads the runs' sandboxes and the browser container from Docker (memory and CPU; needs the `sandbox` profile).
  The agent-runner adds its runs in progress, MCP its requests in progress, the sandboxes their count. One-minute totals
  are kept in Postgres for `PERFORMANCE_RETENTION_HOURS` (24 by default, 1–168) and displayed in five-minute intervals,
  even with telemetry export off; `PERFORMANCE_METRICS=off` stops the Node services' samples. History survives restarts;
  gaps mean no observations, latency is weighted by request count, memory is the highest sampled use per interval (the
  API's working set, the others' container) and CPU the average share of one core. A sampler that can't reach the API
  keeps up to a day of minutes and sends them later.
- MCP inspection: `performance_read` reads that native history of one service (1–168 hours); `telemetry_logs`, `traces_list` and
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
- Confluence is a per-vault integration like Azure DevOps (Configuration → Integrations → Confluence, with a Test connection): its
  switch, site, account email and API token are the `vault:<name>:confluence` row of the `config` table, and the token is never
  shown again. Linked-page loading, the agents' Confluence tools and the chat's use the run's vault's account; while a vault's
  Confluence is off or incomplete they say so. `CONFLUENCE_EMAIL`, `CONFLUENCE_API_TOKEN` and `CONFLUENCE_SITE` in `.env` (and the site
  and email the old PowerLoom-wide Settings saved) are only the fallback of a vault that has saved nothing of its own yet, so an
  install from before keeps working; the first Save of a vault replaces the fallback for that vault (an empty token field
  then copies the `.env` token into the vault's row). Leave the three empty on a new install.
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
  Configure with Claude or Codex also installs PowerLoom's chat skills (`ChatSkills`) from `skills/` where that app reads them.
- Rebuild only after checking `agent_run` for a run without `ended_at`.

## Continue in an existing chat
- **Continue with …** on a PBI, item or review offers **New chat** / **Existing chat**, with title/folder search and
  the current project's conversations first. Configure still starts a new chat.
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

## Facts (docs vaults)
A fact is a short claim proven right (user decision 2026-11-13), kept per project in `<key>/<key>-facts.md` (created with the first fact) as
`## FACT-nnn <claim>`, `> **Current|Stale|Retired** · Created … · Updated … · Re-check after YYYY-MM-DD`, an optional `**Checked in**` line and,
for a Stale fact, `**Stale because**`. Ids are never renumbered or deleted. Agents and chats treat Current facts as trusted knowledge.
- **Propose, confirm, write.** An agent (`fact_propose`, every agent) or a chat (`fact_propose` over MCP) only proposes: `POST /api/vaults/{vault}/fact-proposals`
  makes a question with Accept and Reject buttons (a form with one `buttons` field; the same proposal still waiting is not asked twice). Accept, on the item
  page or with `item_close` (`answers: {decision: "Accept"}`), writes the fact through VaultCapture `register-add` before the item closes, once: the accept holds
  the question's row lock, keeps the written id in `data.fact.writtenId` and refuses a second answer (409), so a double click or a retry after a failed close
  writes nothing twice; a write that fails leaves the question open; Reject and a dismissal write nothing. A chat that already has the user's yes uses `register_add` with `kind: "facts"`;
  `register_close` with status `retired` retires one (heading `[RESOLVED]`, status Retired).
- **Re-check period.** A fact carries `Re-check after` = the day it is confirmed + the period: the proposal's `recheckDays`, else the vault's setting
  (config key `vault:<name>:facts`, `recheckDays`; the default, 90, is PowerLoom's `FactPeriod.DefaultDays` and the only one: PowerLoom sends VaultCapture both dates, from one clock reading; `fact_saveSettings` over MCP calls `PUT /api/vaults/{vault}/fact-settings`, the one writer, and `settings_get` shows the saved value, null while none; no Configuration page for it yet). The vault
  review does not check facts in `reviewCandidates`; its fact check (stage 2) takes only the due ones from `reviewDueFacts` (`readDueFacts(root, today, limit)`: Current facts
  past their date, most overdue first, capped, with `totalDue`). Facts are written only through PowerLoom's API, so the Stale and re-date edits for it are `POST /api/vaults/{vault}/facts/stale`
  (`path`, `id`, `reason`, the `finding` parts, `expectedStatus`, `runId`, `taskId`; it raises the fact's finding in the same call) and `POST /api/vaults/{vault}/facts/redate`
  (`path`, `id`, `recheckDays`, `expectedStatus`) (`FactRegister`, under the register's lock); a fact not in the expected status (the review sends `Current`) answers 409; a fact that
  still holds becomes Current with a new date (the vault's period when `recheckDays` is left out). Agents cannot write a register note: the tech-writer's `write_note` refuses `<key>-facts.md`, `-known-issues.md` and `-open-questions.md`.
- **Vault review (stage 2).** The daily review lists the vault's due facts (`list_due_facts`; the Config option `maxFactsPerRun`, default 10, caps the facts per run, the rest
  continue in the next run) and decides each: `fact_holds` (re-dated with the vault's period), `fact_stale` (Stale with the reason, plus the finding's parts: Impact, Suggested action, Evidence;
  the finding's text is made by PowerLoom) or `fact_unchecked` (nothing changes). The tools only stage. When the run succeeds `commitVaultReview` only calls PowerLoom's API (`applyFactDecisions`;
  the types come from `@powerloom/client`'s generated schema, the posts are the agents' plain `postPowerLoom`, which never throws): the TS side writes no register note, finding or decision row.
  `POST /facts/stale` marks the fact Stale **and raises its finding in the same call**: one transaction holds the finding insert (`local_item`, `kind finding`, `data.fact = { path, id }`, one open
  finding per fact under an advisory lock) and commits only after the register note is written, so a fact is never Stale without a finding. `POST /facts/redate` re-dates (the vault's period when
  `recheckDays` is left out). Both take `expectedStatus` (the review sends `Current`): a fact another run already changed answers 409, which the commit skips, logs and reports in the run's
  outputs, and the next run offers the fact again; another refusal, or no answer at all, is a line in the outputs and never fails the run. `POST /facts/unchecked` records a `keep` decision
  (`vault_review_decision`, `record_id` = the fact id) that keeps a fact the review could not check out of its list for the review period (or until the fact's own Updated date moves), so it
  does not fill the cap every run. Facts not yet due are never offered or checked.
  The Vault page's Maintenance tab lists the facts as a fourth register (Facts): id and project, claim, status (Stale ones amber), re-check date and `Checked in` line, and the open finding of a Stale fact as a link (read only while Facts is shown).
- **Readers.** `readVaultRegisters` returns `facts` as a fourth register, `vault_registers` takes `kind: facts`, `ref_read` reads `FACT-<n>` or
  `<project>/FACT-<n>` (ids are per project; a chat or run reads its own vault), and a PBI's context has a short `<project-facts>` pointer (project, register
  path, counts; never the facts).
- Instructions: the framework (`_framework.md`), the vault's `POWERLOOM.md` and the `AGENTS.md` template each have a short paragraph. An existing
  vault's `AGENTS.md` is the user's and is not rewritten.

## Sync triggers (Flow)
Management and Flow stay apart (user decision 2026-11-11). A sync makes work items and publishes events; it never creates an agent
task. There is no per-vault "Handled by" setting (the `vault:<name>:syncHandler:*` keys were deleted by migration): the events are
always published, and an event no flow listens to is only recorded.
- **Syncs.** The ADO sync mirrors PBIs and bugs (QA's `[BUG]` Tasks are bug work items) and publishes `ado.newBug` and `ado.newPbi`; the
  mail sync raises `ado.newPbi` for the PBIs its mails link and `mail.new` for the mails a flow's filter matches; the pull request sync publishes `pr.assigned` and `pr.newComment`; the draft
  scan (every 10 minutes) lists drafts, closes merge tasks whose draft is gone and raises `vault.newDraft` for each draft it has not seen, but creates
  no tech-writer task itself (a flow with that trigger does). No Management
  refinement task, bug batch task or follow-up review comes out of a sync. Because nothing makes merge tasks, the `drafts` wait of
  `TaskValidation` holds an agent only for a draft that has an open or running merge task; unmerged drafts show in the PBI note's "Vault drafts" table.
  Bug batch tasks made before this (`data.bugs`) are left to close and never stand in for the PBI's own refinement.
- **Management runs are manual.** A run starts by a person (Run on a task, Prepare or plan a PBI, `task_create`, an agent's Run now,
  Continue or Re-run) or by an agent in the pipeline (a task `hand_off` or `task_create` made). Agents' dispatch takes only tasks that exist
  because of a person or an agent (and your own task schedules, which you configured).
- **Flow tasks stay out of Management's pipeline.** A task of a flow execution (`local_item.flow_execution_id`) stays in the task lists and on
  the PBI page, but `AgentTasks.OpenTasks` (the one-per-PBI check of Prepare and `task_create`), the "Other agents' tasks" wait
  (`TaskValidation`) and the PBI's status derivation (`PbiStatusSync`) ignore it. A task of an execution waits only for work outside
  its own execution.
- A flow's `trigger` is a setting of the flow (`flow.trigger`, set with `flow_save`), not a canvas node, and so is its
  `approval` (`flow.approval`, ask by default): every execution of the flow, by hand or by a trigger, uses the flow's approval
  (what ask and auto wait for: `docs/agent-sessions.md`, "Auto runs").
  - `ado.newBug`: the new bugs of one parent PBI go as one event per parent per sync (key `parentId:` + a hash of the sorted
    `bugId:appearance` list); the flow runs on the parent and the bugs (id, title, repro) are in the start nodes' task body. A bug
    appears when it is first seen and again when it is reopened (ADO Resolved/Closed/Done/Removed → open, or reopened in PowerLoom); a
    text edit never fires again. Each bug gets its note, and no task or stage. Nothing waits for an earlier event: a bug that comes later
    is in a later sync's group.
  - `ado.newPbi` (the one trigger for new work; `ado.newTask` was folded into it and a migration moved flows saved with it): fires once
    per PBI (key `adoId`) as it comes into PowerLoom's scope, through a new ADO Task assigned in the sprint, a mail's work item link or a new PBI. A
    PBI that fired does not fire again for its next Task. The first run of a vault seeds the PBIs it already has as seen. A PBI or bug
    PowerLoom created itself (`Source = Local`) never raises it.
  - `mail.new` (a mail in a connected mailbox, key `mailboxId:messageId:flowId`): one event per mail and flow whose filter (the flow's
    `trigger_filter`: mailbox, sender address or domain, subject contains) matches; the flow runs on a new task (the mail's subject as title and
    first line, the mail as `.eml` plus its attachments as files, no PBI). See `docs/mail-sync.md`.
  - `vault.newDraft` (a draft in a vault's `draft/` folder, key `name:captureId`, the GUID VaultCapture writes into a new draft's front matter and keeps on append, so a draft captured again under a name, even on the same day, gets a new event and an append gets none; `name:captured` for a draft without one):
    the draft scan raises one event per draft it has not seen (20 per scan at most); every flow with the trigger runs on it, each on a new
    docs task for the draft (`data.draft`, `path`, `project`, `target`, `source`, `captured`, `createdBy` flow, body = the name, no PBI: the
    shape the tech-writer handles, one draft per task), shown as "New draft <name>". The first scan of a vault records the drafts already
    there as seen and raises nothing for them. A draft that has an unfinished docs task (a hand-off made it) is recorded as seen when the
    scan finds it; a flow run that finds one is left out and the event says why (a second flow on the same draft, or a task made after the
    event: outcome `skipped` when every flow was left out), so a draft has one docs task at a time. The scan makes no task. PowerLoom ships
    the system flow **Docs from drafts** (one Tech-writer node on a `docs` task, New draft trigger, approval Auto): made when a vault is
    added and by the first draft scan of a vault that has none (`vault:<name>:docsFromDraftsFlowSeeded`; none when the vault already has a
    New draft flow; not made again after the user edits or deletes it; tried again at each scan while the Tech-writer is not configured).
    See `docs/new-draft-trigger.md`.
  - `schedule` (the flow's own timetable, user decision 2026-11-29: one more choice in the trigger menu, no panel or node): the flow's
    `schedule` (`flow.schedule` jsonb: `cron`, five fields, at most one run per 15 minutes, and `savedAt`; it has no time zone of its own, the cron is read in the vault's Work hours zone; the menu builds the cron from Every day, Weekdays, Every week on a day or Every N hours from a time,
    or takes a raw one as Custom). `FlowScheduleCronSource` reads the flows with the trigger on every tick, finds the latest occurrence of
    each cron up to the tick, in its vault's zone, and publishes an event (key `flowId:occurrence minute`) when it is newer than the flow's last
    recorded schedule event and not from before `savedAt`: a normal tick and a catch-up after downtime are one path, so the latest missed
    occurrence runs once when the API is back, never a burst, and a recorded one never twice. The run is on a new task named after the
    flow and the occurrence's date (and time, for a schedule that fires more than once a day; no PBI). It is left out (outcome `skipped`)
    while the flow's previous scheduled execution is still active, so runs never pile up. Approval is the flow's own. Task schedules are
    separate, but share the form's preset fields, the vault's Work hours zone (a task schedule has no zone column since `SchedulesFollowTheVaultZone`: this PC's `POWERLOOM_TIME_ZONE` while the vault chose none) and the 15 minute floor on a save (`CronSpacing`); one saved before the floor keeps ticking.
  - `pr.assigned` (a PR newly listed for the user, key `prId`) and `pr.newComment` (other reviewers' new comments on a reviewed PR,
    key `prId:threads:comments`) run on a review task made for the run and claimed by the flow's first agent. `pr.newComment` is one batch
    per PR and sync (user decision 2026-11-14): every comment that check found new is in the one event, and its payload lists them
    (`comments`: thread id, author, file, line, text; `threads`: the thread ids); a comment is never in two events. A comment that
    references a Bug work item (`#id`, `_workitems/edit/id`; not `PR #n`) is the bug's: no `pr.newComment`; the bug (fetched when
    PowerLoom lacks it) is published with the next bug event.
- **Reported bugs** (`POST /api/bugs`, the one path: the `bug_report` tool of MCP chats and of agents in runs; a run's is granted by the
  "Report bugs" integration on the agent's Config and on by default for Autotest, takes evidence the run read, at most ten a run, and creates the bug at once with the run's task and run)
  are PowerLoom work items of type Bug under the PBI they were found on (a link to a child item files it under the child's parent),
  linked (`bug.reported_task_id`, `bug.reported_run_id`, `bug.handled_execution_id`, `bug.pr_id`) to the reporting task, its run, the flow
  execution and the pull request when known. A report publishes `ado.newBug` at once, in one event with the parent's other bugs not
  handed over yet, and makes no Management task. A bug reported by a task of a flow execution (the server reads the execution from the
  `taskId` given, which the autotest agent sends) is that execution's (`bug.handled_*`) and publishes nothing. Bugs reported before this
  rule stay as they are (`[BUG]` Tasks). The same report (vault, PBI, title, repro, priority, plus an agent's own request identity) within 24 hours returns the bug already made (`BugIdentity`, `bug_report_receipt.created_at`); a changed field is a new report. `flow_save` leaves a flow's trigger and approval as they are when they are left out (`none`
  clears the trigger).
- `flow_trigger_event` records each event once per vault, trigger and key with its outcome (`started`, `no-flow`, `failed`;
  `seeded` for what existed before detection began, `skipped` when every flow was left out because the draft has its docs task), and `flow_execution.trigger_event_id` says which event started an execution.
  Every flow on the trigger runs, one paid execution each; with none, the event is only recorded. An event is recorded before its message
  is published: a pending one is published again by a minute sweep after three minutes, and an exception in a flow's start leaves the event
  `partial`/`failed` for the retry (5 s, 30 s, 2 min, then the dead letters), which runs only the flows without an execution. A message
  claims its event (`running`, `claimed_at`) with one conditional write, so two messages never run the same event at once; a claim not
  finished in five minutes is taken again by the sweep, and one whose message failed before writing an outcome goes back to `pending`
  at once (`ReleaseAsync`) for the retry. A bug group is published under a per-parent advisory lock with the eligible bugs
  read again inside it, so racing reports and syncs publish each bug once. The first PR check of a vault that Management handled counts the comments already
  there as seen (`vault:<name>:prCommentsSeeded`), so only later ones raise `pr.newComment`; the migration marked the vaults that ran on Flow as seeded.

## Service token

The API refuses every write without `POWERLOOM_SERVICE_TOKEN` (generated into `.env` by `install.ps1` and `deploy-web.ps1`) as `Authorization: Bearer`; reads and `/health` stay open. Operator access, the rollout switch and the deploy steps: [docs/service-token.md](docs/service-token.md).

## Skills
A skill is a folder `<name>/SKILL.md` whose frontmatter `description:` agents choose it by; the files it links go in the
same folder. The optional `metadata:` → `category:` groups it in the Agents page's Skills tab (by folder, then category).

| Folder | In the containers | PowerLoom |
|---|---|---|
| `skills/` (PowerLoom's own) | `/app/PowerLoom/skills` | edits |
| your skills root, `SKILLS_PATH` in `.env` | `/skills` | edits, takes uploads |
| `../DevHub/skills` | `/app/DevHub/skills` | views only |

- They are searched in that order; of two skills with one name the first folder's wins.
- **Configuration → Agents → Skill folders** (one setting for the whole PowerLoom; MCP tool `skill_folders_save`): which
  folders under your skills root are searched, in what order, and which one takes uploads and your new skills. "Add
  folder" offers the root and the folders up to three levels down that hold skills. Until it is saved, the root itself
  is the one folder. A change counts without a restart; another `SKILLS_PATH` needs the containers recreated, as does
  an install from before the API could write it.
- **Upload** (Skills tab): a `.zip`, a folder or loose files, into the upload folder. Every folder with a `SKILL.md` is
  one skill; a `SKILL.md` at the upload's root takes its `name:`. At most 300 files, 5 MB each and 20 MB in all, of the
  text, script, image and PDF types agents read; a link or a path leaving its skill's folder refuses the whole upload.
  A name another folder has is refused; one the upload folder has is replaced only with **Replace**.
- **Remove** and Replace move the old folder to `.trash/<name>-<time>` inside its skill folder, where nothing loads it
  and you can move it back. A skill an agent uses, or one PowerLoom ships, can't be removed.
- Every save, replace and removal first keeps the old `SKILL.md` in the database (table `skill_revision`); a skill's
  page restores its earlier versions. Other files have no revisions: only a trashed folder has their old state.

## Backups
- `backup` service: one `pg_dump` at start, then daily at `BACKUP_CRON` (UTC) into `BACKUP_PATH` (default `./backups`, the same disk as
  Docker's volumes: copy the dumps elsewhere). It names its dumps `powerloom-YYYYMMDD-HHMM.dump` and deletes only those older than
  `BACKUP_KEEP_DAYS` (14); a dump you take by hand (for example `pre-release-<date>.dump`) is never deleted, so name it anything
  that doesn't match that pattern.
- An update (`scripts/Update-PowerLoom.ps1`) takes its own dump first, with `backup.sh` into the same folder, and stops before changing anything if that fails.
  The update log and a failed update's status name the file; the rollback puts the images back, the database only by the restore below.
- Restore (offline; the profiles name every app, so none is left running against the database):
  ```
  docker compose --profile '*' stop
  docker compose up -d --wait db
  docker compose run --rm --entrypoint sh backup /scripts/restore.sh /backups/<file>.dump
  docker compose up -d --wait powerloom
  docker compose up -d
  ```
  `--entrypoint sh` is needed: the service's own entrypoint is the backup cron. The API starts first because it migrates the schema.
  The restore refuses to run while a client is connected and reopens connections only after the transaction commits.
- Not backed up (each is a volume or folder of its own): the agents' sessions (`powerloom_agent-sessions`: transcripts a task's next run
  continues from), the Codex login and home (`PowerLoom/agent-homes/codex`), the browser recordings (`powerloom_browser-recordings`),
  the repository cache (`adoa_repo-cache`, cloned again on demand) and its run worktrees, the Local SQL servers' data and backup
  volumes (the SQL Server containers the sandbox service starts), the telemetry history (`powerloom_telemetry-data`), the vaults,
  skills and repositories on the PC (those are your own folders), and `.env`. Only the Postgres database is dumped: all flows, tasks, runs, settings
  and the usage records (`agent_usage`) are in it.
- Log and trace retention is the daily artefact cleanup's, per vault, and nothing else deletes it (the agent-runner no longer purges
  anything): run events by the Artefact cleanup's Run events days (a vault's successful runs, 90), Events of failed runs days (its
  failed, blocked, aborted or unfinished runs, 180, 0 keeps them) and Configuration → Sync → Log retention's Run events of no vault
  (a vault job or chat, a deleted task or vault; 90); the runs' tool call log, the outside reads log and
  the failure reports and the dead letters (30) by Configuration → Sync → Log retention (`TOOL_CALL_RETENTION_DAYS`, `DATA_ACCESS_RETENTION_DAYS` are the defaults
  the API reads while nothing is saved there; the tool calls never outlive the outside reads). The cleanup is a dry run until its switch is turned off.

## Updates
PowerLoom updates itself from the `release` branch (user decision 2026-11-27). Publishing an update means pushing
(or fast-forwarding) `release`; development stays on `main` and feature branches.
- **Trust:** whoever can push `release` runs code on every PowerLoom that follows it. Limit who can push it; with
  `Register-UpdateTask.ps1 -VerifySignatures` the updater takes only commits signed with a key the PC's git trusts.
- The "PowerLoom Updater" Windows scheduled task (`scripts/Register-UpdateTask.ps1`, added by `install.ps1` unless
  `-SkipUpdateTask`; `-IntervalMinutes`, default 1; `-Remove`) starts at every sign-in and ticks every minute for good (user requirement
  2026-12-02: it autostarts; an Update click starts within about a minute) and runs `scripts/Update-PowerLoom.ps1` as the signed-in
  user, without a window (`conhost --headless`). A tick only asks the API (`GET /api/update`) whether an update was requested and
  ends within seconds (time limit 5 minutes): the release check, at most every 15 minutes (stamp in `logs/update-check-state.json`),
  and the update run in a worker process of their own (`Update-PowerLoom.ps1 -Worker`) that holds `logs/update-lock.json`
  (one check or update at a time; a tick that finds a live worker starts nothing, a lock whose process is gone is cleared, a
  worker alive after 6 hours is stopped). What the task was registered with is kept in `logs/update-task.json`: after a
  successful update the updater registers the task again with the same values by the release's own `Register-UpdateTask.ps1`.
  A task that differs from that definition (registered by an older script, no logon trigger, a repetition that ends, another
  time limit) is registered again with its own values: every tick compares it and starts the worker to do it (never the tick
  itself, which runs under the task), `install.ps1` does it, and the recreation that ends an update (`deploy-web.ps1
  -RollbackOnFailure`, which every updater runs from the release, even one from before this) starts `Repair-UpdateTask.ps1`,
  which waits for that updater to exit and then registers it, so the first update to a release with a new registration
  applies it (user requirement 2026-12-02). A PC whose task doesn't run at all (disabled, deleted) can't do this itself:
  `pwsh scripts/Repair-UpdateTask.ps1` registers its task again with its own values, `pwsh scripts/Register-UpdateTask.ps1`
  registers a missing one.
  The check fetches `release` and reports to PowerLoom
  (`PUT /api/update/check`) how many commits the checkout is behind, the release notes it doesn't have yet, or why the
  check failed. The notes come from `RELEASE-NOTES.md` (newest section first; each `## <date>`, optionally with a
  title and, once published, the release's version before the date, then `- ` points): the sections `origin/release` has and this checkout doesn't, at most 3 sections and 20 points
  (`scripts/Deployment.ReleaseNotes.ps1`). No file or no new section: no notes. Commit subjects are not sent.
  The check also reads `VERSION` from `origin/release` (CalVer `YYYY.M.N`, `scripts/Deployment.ReleaseVersion.ps1`; none for an
  older release) and the popup titles the update with it. The developer publishes with `pwsh scripts/Publish-Release.ps1`
  from the integration checkout on `powerloom-flow` (`-DryRun` shows what it would do): it takes the next version from the
  remote's `releases/<year>.<month>.*` branches, writes `VERSION`, stamps the newest notes heading when that heading isn't on
  `release` yet, commits, and pushes HEAD to `releases/<version>` and to `release`. Every release keeps its own branch
  (`releases/`, plural: git can't hold `release/x` next to `release`); `release` is the one pointer the updaters follow.
  `Publish-Release.ps1 -Version 2026.12.2` moves the pointer to an existing release, back too (a force push with a lease on
  the current commit). An updater whose checkout is ahead of a pointer that moved back switches to it, as long as every
  commit it leaves is on a `releases/*` branch (it fetches them with `release`); a commit on no remote branch stops the update.
- Only the updater reports checks and progress: it sends `.env`'s `UPDATER_TOKEN`, which only the API container gets
  (`Updates__Token`), next to the service token every PowerLoom caller sends (the API refuses writes without it,
  `docs/service-token.md`). `install.ps1` and `Register-UpdateTask.ps1` generate it; the API reads it when it is recreated.
  `Register-UpdateTask.ps1 -RotateToken` replaces a leaked one (then recreate the API: `deploy-web.ps1 -WithApi -WithRunner`).
- **New apps and options** (user decision 2026-12-01: an update asks only about what is new): when a newer release is found, the
  check also reports the choices the release's `scripts/install-choices.json` lists that this install was never asked about
  (`INSTALL_CHOICES_OFFERED`), installed or not (`newChoices`: name, title, kind, installed). The popup shows them only when there are some,
  as a list of checkboxes, ticked for an app the install has and unticked for one it lacks, under the notes ("New in this release: choose what to install"; the same in Management, Flow
  and Configuration, since `UpdatePopup` is shared); **Update** sends the ticked names (`POST /api/update/request`
  with `install`; the API refuses a name that was not offered) and the next check hands them back to the updater; an installed app left unticked is removed (its profile goes from `.env`). With none new
  the popup is as it always was. After the checkout has moved to the release, the updater runs the release's own
  `scripts/Apply-InstallChoices.ps1` for the ticked names: the profiles and the `.env` values an option needs (address,
  generated tokens) go in before the build, and DevHub, which is not in Docker, is installed with the installer's own step.
  An update has nobody to ask, so DevHub is installed only when its dev-secrets store is already known (the one that exists:
  `DEV_SECRETS_VALUES_DIR`, `DEVHUB_STORE`, beside the repository), never in the repos folder, and never by restarting a DevHub
  with running stacks; otherwise the update goes on and its final message says to run `pwsh scripts/install.ps1 -ChooseApps`
  once. When the update worked, every choice it offered, ticked or not, is recorded as offered; when it failed nothing is, and
  the popup lists them again with Try again. A release whose list cannot be read offers nothing and the update goes on.
- Management, Flow and Configuration each show a popup in the bottom-right corner titled by the newest notes' date,
  with its points and the older sections folded under Earlier (`UpdatePopup` from `@powerloom/ui`; each app serves `/api/update` and its own server action). **Update** asks for the update (a server
  action, so another site's page can't); **Later** hides it until a newer release commit. Checks that have failed for
  an hour (no network, a revoked sign-in) show as such, until Later.
- The task's next check fast-forwards the checkout, builds the images (`deploy-web.ps1 -BuildOnly`), then recreates
  the containers (`-SkipBuild -WaitForRuns`): no new agent run starts, the runs in progress and the open chat sandboxes
  and browser sessions finish (up to 4 hours, `-WaitMinutes`), then the API, the installed apps, the option services and
  the runner are recreated on the `live` images. The popup follows it through the restart
  and offers Reload; when PowerLoom stays away for 10 minutes it says so.
  An update someone asked for (the Update button) opens a window on this PC that follows the update's log (`scripts/Show-UpdateLog.ps1`) and says how it ended;
  closing it leaves the update running, and the checks every few minutes stay windowless.
- DevHub (`scripts/Deployment.DevHubUpdate.ps1`, run by `deploy-web.ps1` on the live stack before it recreates the containers,
  not by `-BuildOnly`): an install that uses DevHub gets it installed and started by the update, with the same step as
  `install.ps1 -Apps ...,devhub` (build, the logon task, `DEVHUB_URL` and `DEVHUB_TOKEN` in `.env`), so a release that moved
  DevHub out of its old folder doesn't leave the PC without it. An install uses DevHub when the installer installed it
  (`DEVHUB_INSTALLED=true` or its logon task) or a vault switched DevHub on in Configuration with this PC's address
  (`localStack` in the `config` table, port 47811): the way DevHub ran before it became an install option, started by
  hand. A bare `DEVHUB_URL` and `DEVHUB_TOKEN`, an agent's DevHub switch and a dev-secrets folder alone don't count, and
  an install that never used DevHub gets nothing. A DevHub that runs, or answers on its port, is left alone (an update
  doesn't rebuild or restart it; rerun the install for that); one that is installed but stopped is started. The store is
  the one that exists (`DEV_SECRETS_VALUES_DIR`, `DEVHUB_STORE`, beside the repository), else a new one in the default
  folder, never overwritten, and its token is kept (made only when missing). An update can't ask, so a new install whose
  store is inside the repos folder is refused instead of asked: the warning says to rerun the install with
  `-AllowStoreInReposRoot` (an installed DevHub already passed that question). When anything fails (no .NET SDK, the
  port taken, the build) the update goes on with one warning, `DevHub couldn't be installed: <reason>; run pwsh
  scripts/install.ps1 -Apps <your apps>,devhub`, that also names an old `DevSecrets` folder that is still in the
  checkout (nothing is deleted).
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
- A failed update (`-RollbackOnFailure`): before building, the images the API, the runner and the option services
  built from their own Dockerfile (the browser) run are tagged `<image>:previous` and listed with their ids in
  `logs/previous-images.json`; when a step fails, exactly those are tagged back and whatever was recreated is recreated
  on them, the checkout moves back to that commit, and the popup shows the reason with Try again. A database the new
  API already migrated stays migrated: the old API runs on it while migrations only add, and a failure names the
  release's migrations that drop, rename or alter (restore the latest backup if the old version doesn't start). The
  Skills page's edits survive the rollback too: the release touched none of them, so the old API finds every shipped
  skill as it left it. Each update writes `logs/update-<time>.log`.
- An update cut off by a restart, a logoff or the worker's 6-hour limit: `logs/update-pending.json`, written before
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
The sandbox is a general feature, not only for code: any agent whose Config grants Sandbox can `sandbox_open` on a task with no repo (research, docs, mail) and gets an empty `/workspace`, with the same isolation as a coding run (a non-root user, no network but the egress proxy for restores, no runner secrets, no Docker socket, CPU, memory and process limits). To look inside a file, `sandbox_copy_attachment` copies one attachment the run can already read (its PBI's or its task's `ATT-<n>`) as bytes, through the sandbox service and never through a worktree, into `/workspace/files/<name>` (one plain name; at most 20 MB a file and 100 MB in all), and answers the path, the size and the sha256 it read back inside the sandbox. Any file type can be attached (up to 20 MB): a type PowerLoom cannot read, such as an archive or a program, is stored as bytes with no text, and `read_attachment` on it says it is a binary file to copy into the sandbox. The image has `file`, `unzip`, `7z`, `tar`, `strings`, `xxd`, `hexdump` and `exiftool` for it. `run_command` refuses, with the reason, to execute or `chmod` anything under `/workspace/files` or `/workspace/extracted`; that is an explanation for the agent, not a boundary: the two folders are `noexec` (running a file there fails), and the sandbox has no network, no secrets and no rights, but an interpreter given the file's text (`cat file | bash`) is not stopped. Both folders are memory filesystems of a fixed size (160 MB and 512 MB; all of `/workspace` is one, 512 MB, in a sandbox opened with no repo), no file a command writes is over 1 GB, and the service stops the whole sandbox container (through Docker, so no process can hide from it: one that detached, one that took another name, a full process limit) and removes it when the workspace volume passes its cap, or cannot be measured, and the agent is told why and opens a new one; a small archive that expands to gigabytes ends at the limit of its folder and the sandbox lives on. Once a file is copied, everything the agent reads from the sandbox (command output, the Read tool, a background process's first output) starts with a note that it is untrusted data. Rebuild the sandbox image (`docker build -t powerloom-sandbox - < Dockerfile.sandbox`) for the inspection tools.

Every shell command of an agent runs in its run's sandbox (`apps/sandbox`), never in the agent-runner (AE, 2026-11-14): the
Claude `Bash` tool and the Codex `Bash` tool alike, GSD's included. The sandbox is a non-root container with no network and none
of the runner's secrets, with the run's worktree mounted at its own path (so the shell and the file tools see the same files) and
a git dir of the run's own; `.claude`, `.codex`, `.agents` and the worktree's `.git` file are read-only in it. So the shell is an
ordinary one: variables, `$(…)`, redirects, pipes, `node`, `npx`, `python`, `find -exec`, absolute paths and git with any option
work, and what they can reach is the sandbox. Only publishing is refused, naming the rule (a person's step): `git push`,
`fetch`, `pull`, `clone` and `remote`, `gh pr`, `az repos pr`. What stays in the runner is checked as before: the file tools
(control paths, `secretsGuard`, `realPathGuard`) and the runner's own git. A run with the shell grant whose sandbox cannot be
reached (no `SANDBOX_URL`, the service down, no worktree mount) has no shell: its `Bash` calls are denied. The runner has no
shell path of its own for agent commands, and no switch to turn one on.

A build or test command (the vault's `repoCommands`, or one starting with `dotnet build|test|restore`, `npm test`,
`npm run build|test`, alone or with `cd` and output filters such as `| tail`) gets the build route's treatment, in the same
sandbox and on the live worktree: the repo's packages are restored once, the call goes to the run's build log, and the result
carries the exit code, the output and, when the output was cut, its failed tests and compiler errors. So GSD's executor and
verifier sub-agents build and test with their plain Bash tool; the orchestrator also has `sandbox_sync` and
`run_command`. Packages come from the vault's package cache, a Docker volume `sandbox_restore` fills through the egress
proxy and every command reads offline (NuGet's only source is the cache, npm runs offline). Design and stage notes:
`../docs/design/sandbox-shell.md` (§10 for the clean-up).

To prepare a host and a vault:
0. GSD itself: `npm install @opengsd/gsd-core@1.19.0` in a folder under `REPOS_ROOT` on the PC and set `GSD_CORE_DIR` in
   `.env` to that package's path as the agent-runner sees it (`/repos/...`); the runner refuses any other version.
1. Build the image: `docker build -t powerloom-sandbox:live - < Dockerfile.sandbox` (.NET SDKs 10 and 9 with runtime 8,
   Node 24, Deno, Python 3, PowerShell 7; `scripts/deploy-web.ps1` builds it when it is missing). It is the catalogue's `general`
   image (`sandbox-images.json`, written `${COMPOSE_PROJECT_NAME}-sandbox:${IMAGE_TAG:-dev}` and filled in by the sandbox
   service, so a stack runs its own image); a vault that needs other toolchains builds an image `FROM` it and adds an entry there.
2. `.env`: `sandbox` in `COMPOSE_PROFILES`, `SANDBOX_URL=http://sandbox:3300`, `SANDBOX_TOKEN` and `SANDBOX_PROXY_SECRET`
   (long random values), then `docker compose up -d`. Without the proxy secret every restore gets the fixed host list
   `SANDBOX_PACKAGE_HOSTS` instead of its vault's.
   A second stack on the same Docker host (the dev stack, `docker-compose.flowdev.yml`) sets `POWERLOOM_OWNER_PREFIX`
   (letters, digits, `.`, `_`, `-`; empty = none, as on the live stack) in front of every run and chat owner name
   (`flowdev-powerloom-run-<id>`), so its sweeps never reach the other stack's sandboxes, browser cases or DevHub stacks;
   the sandbox service also marks its containers with the prefix (label `powerloom.stack`) and removes only its own
   stack's leftovers at its start. It needs its own token, proxy secret and networks; its images are named after its compose
   project (`powerloom-flowdev-app:dev`, `powerloom-flowdev-sandbox:dev`), so it needs no image setting.
3. Configuration → Agents → Sandbox (or the MCP tool `sandbox_saveSettings`; `settings_get` lists them): the image
   (empty = `general`) and the package hosts (default `api.nuget.org`, `registry.npmjs.org`, `deno.land`, `*.deno.land`, `jsr.io`, `*.jsr.io`; a list saved earlier replaces the default, so add the Deno hosts to it for a repo with a `deno.json`): names, `*.example.com` for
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
   `settings_get` lists them). The build route takes any of them (also with more arguments: restore once, build log, failure digest), and the
   implementation agent's GSD gets its repo's as `workflow.build_command` and `workflow.test_command`. Each is a single
   command or `cd <folder> && <command>`: a compound isn't routed, so saving one is refused. Stored as the vault setting
   `repoCommands`. A repo also has optional review checks (Settings → Repositories, or `repo_saveCommands`' `checks`: `name: command`
   per line, same single-command rule; `{files}` stands for a review's changed files: at most once, unquoted, the only `{…}` token allowed,
   stored as typed, and the engine passes each changed path as an argument of its own, never pasted into a shell line, because PR file names can hold
   spaces, `;`, `$(…)` and backticks; a check without it runs on the whole repo): what a review runs in its sandbox to read compiler and
   analyzer warnings, only when the review agent's Config grants Run compiler and analyzer checks (off by default; a repo with no checks uses its build command). The review's sandbox has the PR's code and its merge base, restores packages from the merge base's files only (never the PR's build files, which would run with the feeds' sign-ins), builds offline, and reports only the warnings the PR adds (head findings the base lacks) in its first message and in a *Compiler and analyzers* summary section: per check passed, N added, skipped with why, or cut. Every failure is a skipped check, never a blocked review; a follow-up checks the whole PR again, a run for other reviewers' comments with no code change checks nothing. Config options: check command time (5 min), all checks time (12 min), findings reported (30), changed files given to a check (200). Compiler text is untrusted data to the review model. A repo whose solutions need more than its root says so through `repo_saveCommands` too (no row in Settings yet):
   `restore` (the solution `sandbox_restore` restores), `areas` (a folder with a solution of its own, such as `Signals` with
   `Signals/PVS.Signals.sln`, with its restore, build and test; `sandbox_restore` without a target restores the root's and each area's)
   and `siblings` (catalogue repos its solutions reference next to it, such as PVS.Shared for `..\PVS.Shared\x.csproj`: they are
   copied into the sandbox beside the repo, which is then built from a copy of its worktree, and restored with them in one tar).
   A runner does not fetch git submodules, so a submodule's repo is declared as a sibling instead; a submodule that is initialised in the repo cache's clone (by hand, no fetch) is copied into its folder at the commit the clone pins, without any `.git` of its own, and one that is not is named as empty when the repo is opened. A restore that fails on a dropped connection or TLS handshake (Deno, npm, NuGet) runs the step again up to twice with a wait; refusals and missing packages are not retried. A worktree copy carries `.planning` and `.claude` (GSD's plan and tools) except files that hold a secret by name or text. When a plan is saved, a folder it
   changes that has a solution of its own, which the repo's restore target, its commands and its root solution don't cover, is
   listed in the plan's assumptions. A root solution with stale entries (PVS.Internal's lists `Patients\src\Querying.SourceGenerator`, a
   folder that no longer exists) can't be fixed by copying anything: restore and build the area's own solution instead.
6. Agents page: switch on the agent's Sandbox integration.

## Browser for agents
Agents drive PowerLoom's own recorded headless browser (`apps/browser`, design in `docs/browser-service.md`): one
Playwright MCP with Chromium per run or chat session, video and trace in the `browser-recordings` volume, reachable
only through the `browser-egress` proxy, which lets a case reach its vault's origins only. `localhost` in a URL is this
PC (Docker Desktop forwards to apps bound to loopback); PowerLoom itself is `http://web:3000`. `http_request` goes
through the same proxy. Secrets stay in DevHub: with the vault's DevHub on, `browser_type_secret` types a value and
`http_request` fills `{{secret:<name>}}` without the agent seeing it.

To prepare a host and a vault:
1. `.env`: `browser` in `COMPOSE_PROFILES`, `BROWSER_URL=http://browser:3400`, `BROWSER_TOKEN` and
   `BROWSER_PROXY_SECRET` (long random values), then `docker compose up -d` (builds `powerloom-browser`).
2. Configuration → Agents → Browser (or the MCP tool `browser_saveSettings`; `settings_get` shows it): switch it on and
   list the origins, e.g. `http://localhost:5000`, `https://localhost:5001`. Stored as the vault setting `browser`.
3. Agents page: switch on the agent's Browser integration (agents saved with DevHub on keep the browser).

The cache volume is `powerloom-packages-<vault>-<hash>` (label `powerloom.package-cache`); it outlives the sandboxes so
a vault's next run builds without fetching again, and restores into it take turns. Remove it with `docker volume rm` to
start the cache over. A package a repo doesn't reference yet is fetched with `sandbox_restore`'s `packages` (the restore
runs `dotnet add package`); `run_command` refuses `dotnet add package`, having no network.
A restore uses the repo's unchanged files. A .NET project added in the run's worktree is found at each restore and sent
as a stand-in with its Sdk, target frameworks and references only (not in a repo with its own
`.powerloom/sandbox.json` restore); a ProjectReference of it is kept only when it names a project of the repo or of a
sibling repo. A project that needs Windows (NETSDK1100) does not fail the restore: the step runs once more with
`-p:EnableWindowsTargeting=true` and the answer names the project, which can't be built here.

## Mail sync
Connected mailboxes (Gmail, Microsoft 365 / Outlook, IMAP; read only; per vault) are read on the vault's import schedule (Settings,
default every 5 min, or the `pbi_importNow` tool; `src/PowerLoom.MailIntegration`). Each mail is handled once: ADO work item
links in it sync those PBIs and raise New PBI, and each New mail flow whose sender/subject filter matches gets an event and runs on a
new task with the mail attached (the link job reads one chosen mailbox of the vault, only mails with one of its subjects:
Configuration → Sync → Mail sync, shown only with Azure DevOps). Each mailbox keeps the provider's own cursor; its first run marks the mail already there as seen. Setting up the Google and Entra
OAuth apps, the redirect URI (`Mail__PublicBaseUrl`) and the filter: `docs/mail-sync.md`. PowerLoom reads no import inbox folder; the
meetings import from `tools/audio-capture` was removed 2026-11-28.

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
- `apps/agent-runner/src/GsdWorktreePreparer.ts` prepares a per-PBI git worktree before the first GSD command (not wired into a run yet): creates `.planning/` (without it `gsd-tools.cjs` remaps to the main checkout), sets `commit_docs: false` in `.planning/config.json` (existing keys kept), appends `.planning/` and `.claude/` to the git exclude file, installs `@opengsd/gsd-core` 1.19.0 locally, and sets the run's commit identity with `git config --worktree`. The exclude file is `git rev-parse --git-path info/exclude`, which in a linked worktree is the main repo's `info/exclude`, shared by all its worktrees; `.gitignore` is never edited. The installer writes hooks and permissions to `.claude/settings.local.json`. The run loads no setting source of the worktree (the CLI would discover skills and agents in folders the agent can write): the runner gives GSD's commands (a local plugin), sub-agents and allowed hooks as `AgentRequest.extensions` (design `docs/design/sandbox-shell.md` §8.10).
- GSD on Codex (AE stage 3, 2026-11-13): a planning or implementation agent whose model is `openai-codex` works in the same worktree as a Claude one. The preparer installs GSD for both runtimes (`--claude --codex`, with the installer's temp home, so it never writes `~/.gsd`), and for a Codex run writes `runtime: codex` and `resolve_model_ids: omit` into `.planning/config.json` and drops Claude's `model_overrides` (a Claude run takes those two keys out again). The Codex CLI is started in an empty folder of the runner's own, never in the worktree, with `shell_tool` off, a read-only sandbox, no network, `project_doc_max_bytes: 0` and its HOME set to a folder of the runner's own that holds a copy of GSD's skills (`.agents/skills`, taken from the install before the agent can write): it finds no skill, `AGENTS.md`, config, hook or MCP server below the worktree. Its tools are the MCP server's `Read`, `Edit`, `Write` and `Bash`, with Claude's names and fields, and every call passes the run's guards first (secrets, folder, the request's own policy). `Bash` goes to the same sandbox shell host as a Claude run's (fail closed without one, background supported, the folder kept from call to call, builds through the shell route); `Read`, `Edit` and `Write` go to the sandbox's file editor, extended to the worktree root (`POST /sandboxes/{id}/read` is new), so no runner file or process serves a Codex tool. Each exec in a sandbox with a worktree links `$HOME/.codex/gsd-core` and `$HOME/.claude/gsd-core` to the worktree's read-only copy. Prompts name GSD's commands `$gsd-...`; sub-agents (`spawn_agent`) are on only with the `subAgents` grant, and their tokens count in the run's budget; Codex runs count the model's messages, not its tool calls, as turns, with a separate cap on tool calls (the agent option "Tool calls per run", `maxToolCalls`, default 1500). Design `docs/design/sandbox-shell.md` §9. Codex has no typed sub-agents, so a Codex run is told how to start each GSD role as a generic sub-agent that loads its `.codex/agents/<role>.toml` (`codexGsdRolesSection.ts`).
- Model per task (2026-11-21): a task may carry `data.runModel` (`{model, effort?}`, a model of AgentConfig's catalog, Claude or Codex for any agent; task_create's `model` and `effort`, the C# `CreateTaskRequest`). It sits beside `runConfig`, not in it: a flow's claim rewrites `runConfig` from the node, and a Re-run copy carries `runModel` over. `loadTaskContext` puts it over the agent's model (the provider comes from the catalog), so the provider hold, the connection check, the runtime, `agent_run.model`, the price and `endTask` all see the model that runs; an unlisted model blocks the task with the reason, and a changed model starts a fresh conversation (`planConversation`). GSD's sub-agents take models by role for the run's provider (`roleModel` in AgentConfig: strong for the orchestrator, executors and verifiers, fast for mapping and research), with `data.gsdModels` still setting executor or verifier by exact catalog id of that provider; a Codex run's `model_overrides` are dropped by the runner, so its sub-agents inherit the run's model, and a task with `gsdModels` on a Codex run is blocked with that reason. MCP `task_create` lets a chat set any catalog model (agents can't; budgets cap the cost).
- Child tasks take the model (2026-11-22): a task created from another task inherits the parent's `data.runModel` (model and effort): an agent's `task_create` and `hand_off` (the run's commit, `runModelData`), the refinement follow-up and the vault review's actualize task. Inside a flow, a task placed as a node's (the node a call reaches) takes the flow execution's target task's model instead of its sender's (`flowSpecOf` puts it in the node's data; the steps the engine makes itself take it through `TargetCarry`), so a cheap model chosen for one step doesn't travel down the flow or into a loop's next round; a task a flow doesn't take as a node's, and every task outside a flow, keeps sender inheritance. A coordinator may set `model` and `model_effort` on either call; that wins over inheritance and stays with that child, is checked against the catalog (an unlisted id is a tool error naming the valid ones), is ignored for a hand-off to a person, and when the call joins a step's task that is already open the answer says so (that task keeps its own model). A parent without a `runModel` gives its child none, so the child's agent model applies; schedules still refuse a model; `data.gsdModels` is not inherited (it names GSD sub-agents of one implementation run). Budgets still cap each agent's cost per run and per day.
- Writes a run holds (actions A8.4): in a run, `task_create` and `vault_capture` are the actions `task.create` and `vault.capture` with the run's own fields (`stagedActionToolOf`; `stagedTaskCreation`, `stagedVaultCapture`): a call is checked at once, noted in memory and written by the run's commit, so a failed run writes nothing. A run that continues one stopped before its commit takes the earlier successful calls of its conversation again, in order, which rebuilds the notes and their `new:<n>` numbers (`replayDraft`, `replayOnResume`); once the earlier run's commit completed they are not taken again. Calls recorded under a replaced tool's name are taken as its replacement's (`resume/formerToolNames.ts`; the capture tool also reads the earlier `to_fill`), and a call no tool of the run can take is named in the continuation note. A chat runs the actions themselves, which write at once; a user action's script may invoke neither (`builtInAccess.ts`).
- Hand-off (v1, 2026-10-28): every agent hands work on with `hand_off` (`packages/agents/src/handoff`): it creates the target item (agent task, human task, question), a `handoff` row (intent `continue` | `ask` | `review` | `return`, gate `approve` | `answer` | `none`, package body and refs) and the dependency. `task_create` only creates agent work nothing waits for. `packages/core/src/handoffs/renderHandoff.ts` renders the receiving agent's first block, the human task body and the Continue note's "Hand-off" section; `settleTask` ends a run by its hand-offs' intents; the dispatcher blocks a task whose gated dependency closed without `approve` (or without an answer) (`src/PowerLoom.Domain/Tasks/HandoffGates.cs`).
- Implementation (wave 3, 2026-10-29): the `implementation` agent takes `implement` tasks (`packages/agents/src/implementation`). It reads the plan review first: approve → GSD executes the plan on the PBI's work branch in its worktree (stored on the PBI at its first run as `<type>/<id>-<short-description>`: `bugfix` for a Bug, `feature` otherwise, a child item's being the top of its parents'; `pbi_get` shows it and its branch type, `pbi_saveBranch` changes the branch and `pbi_update` the type it is first named with) (local commits only, no ship step); changes, corrected facts or a PBI changed since its plan (`planning_snapshot.pbi_content_hash`) → a `design` task with the changes; a cancelled review → blocked. The planning agent marks its implement task `data.readsReview`, so `HandoffGates` lets a review that asked for changes through to it. `write_implementation` stores `implementation_snapshot`; the hand-over human task gets the branch, the worktree and the pull request description, and the worktree is held with `git worktree lock` (reason names the task) until someone unlocks it. A task without a PBI is planned and built the same way on `powerloom/task-<root>`, the root task being the flow execution's target or the top of its parents; its plans and builds are stored under `task_id` (exactly one of `pbi_id` and `task_id` is set), its repo is the first of its `data.repos` in the vault's catalogue, and `pbi_content_hash` then holds a hash of its title, body and `doneWhen`. A task's `data.gsdModels` (`{"executor": "<model id>", "verifier": "<model id>"}`) sets its execution models; the default is Opus 5.5 for both.

## Code rules
The vault keeps the team's code rules in `code-rules/` (a note per repo with `RV-nnn` rules, `global.md` with `GR-nnn`; categories, optional Do/Don't examples). The review agent writes them and drafts replies to other reviewers, `codeRules_read` reads them, `review_createFixTask` makes one task for a review's open comments, and the startup moves the old `review-rules/` notes over. See [Code rules](docs/code-rules.md).

## Test cases
The vault keeps every case Autotest plans in `test-cases/<repo folder>/<feature>.md` (ids `CASE-nnn` per repo, Draft, Active or Retired, with the last result), written only by the API. Test runs reuse them, regression runs replay the Active ones, and Reviews → Test cases lists them. See [Test cases](docs/test-cases.md).

## Your own actions
A vault adds its own tools in `actions/<name>/` (a manifest and a TypeScript entry, run with Deno, off until granted).
See [User actions](docs/actions.md).

## Demonstration
See [Demonstration agent](docs/demonstrations.md) for local/remote tasks, screenshots, portable Confluence handoffs and rollout.
