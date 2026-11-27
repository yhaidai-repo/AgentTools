---
name: dev-local-run
description: Configure the services of a project for a local run on this machine, or run them, with the DevHub tool (D:/Projects/AgentTools/DevHub, project files and values in your dev-secrets store folder, DEV_SECRETS_VALUES_DIR). Writes the services' .NET user secrets and routes their calls to the other services run locally and to remote dev instances for everything else. Use when the user asks to configure, prepare, set up or start a project or service for local run or debugging, to run several services locally together, to point one service at a local or remote instance of another, to switch to local or remote infrastructure, or to add a secret, key, project or service to the store.
---

# Configure a local run

Tool: `D:/Projects/AgentTools/DevHub` (scripts, hooks, the AppHost, `README.md`; in the AgentTools git repo, no secrets).
Store: your dev-secrets store folder (`DEV_SECRETS_VALUES_DIR`, written `<store>` below). When it is not set, say so and stop: never guess a folder.
Project folder: `<store>/projects/<key>/`: `manifest.json` (the services: what each starts, ports, readiness, dependencies, hooks), `map.json` (config key → value name, or a call to a service) and the project's own notes `dev-local-run.md`. Scripts take the project from `DEV_SECRETS_PROJECT`, or the only folder there.
Values: `<store>/values.*.json` (outside git; never copy them into AgentTools). Read the tool's `README.md` when something here is not enough.
Never print, copy into chat or commit a secret value. Show key names, value names, hosts only.

**Read the project's `dev-local-run.md` first**: it names the services, their local URLs, how requests map to them and the project's setup traps.

## 1. Translate the request into services

- A service is a resource of `manifest.json`, the source of truth; its local URL is the value `<service>-url` of `values.local.json`.
- "Configure X for a local run" → `-Local x` (all dependencies remote).
- "Run X and Y locally" → `-Local x,y` (they call each other locally).
- Environments are `values.<env>.json`: `dev` (default), `local` and any the project adds. Local database, storage or bus → check that the values file has the override, else ask for it.
- A service name you can't map → ask; don't guess.

## 2. Run

```powershell
D:/Projects/AgentTools/DevHub/Use-DevSecrets.ps1 -Local <services> -DryRun
D:/Projects/AgentTools/DevHub/Use-DevSecrets.ps1 -Local <services>
```

Dry-run first and show the `[calls: …=local|remote]` lines. Run the real write without asking when the request was clear; it only touches the listed services' user secrets and keeps a `secrets.json.bak`.
If the script reports problems, it wrote nothing: fix the store (step 4) or tell the user which value is missing.

### Run the services, not only configure them

When the services must actually run (a test, a check, "start X and Y"), run the project's AppHost with its manifest (the engine DevHub uses). A shell call may start a new process, so run the `DEVHUB_*` lines and `aspire start` in one call:

```powershell
$env:DEVHUB_MANIFEST   = "$env:DEV_SECRETS_VALUES_DIR/projects/<key>/manifest.json"
$env:DEVHUB_VALUES_DIR = $env:DEV_SECRETS_VALUES_DIR
aspire start --apphost D:/Projects/AgentTools/DevHub/DevHub.AppHost --non-interactive --nologo
```

Then start each service, once per service (its dependencies start with it):

```powershell
aspire resource <service> start --apphost D:/Projects/AgentTools/DevHub/DevHub.AppHost
```

Status, logs and stop:

```powershell
& "D:/Projects/AgentTools/DevHub/DevHub.AppHost/Scripts/state.ps1" -AppHost D:/Projects/AgentTools/DevHub/DevHub.AppHost -Name <service>,<service>
aspire logs <service> --tail 200 --apphost D:/Projects/AgentTools/DevHub/DevHub.AppHost
aspire resource <service> stop --apphost D:/Projects/AgentTools/DevHub/DevHub.AppHost    # every started service, dependencies included
aspire stop --apphost D:/Projects/AgentTools/DevHub/DevHub.AppHost
```

- `aspire resource … start` does not mean ready: repeat the status call until each service is running and healthy, and read the log of one that fails. A failure leaves the others running.
- Only the named services and their dependencies run; there is no services filter for `aspire start`.
- Values environment: set `$env:DEVHUB_ENV` in the `aspire start` call (`local` = local links and infrastructure); without it the manifest's `defaultEnvironment`.
- Branch: the AppHost creates no worktree and switches no branch. Point it at an existing checkout or worktree: `$env:DEVHUB_REPOS = '{"<repo>": "<folder>"}'` in the `aspire start` call.
- Background workers (a host with the `worker-config` hook runs none by default): `$env:DEVHUB_CONFIG` = a JSON file such as `{"<service>": {"workers": {"<Worker>": {"RunAtStart": true}}}}`.
- If the AppHost ended before such a host was stopped, its workers file stays replaced: run `D:/Projects/AgentTools/DevHub/hooks/Restore-WorkerConfig.ps1 -Resource <service>`.
- Don't run a project by hand while DevHub runs it (fixed ports). Don't paste the dashboard link `aspire start` prints or logs: they can hold secrets.

Config goes in as environment variables, so this does not touch user secrets; the manifest's hooks prepare the checkout. Always stop the services and the AppHost when done. Read the README's "Start a local stack" before changing this.

## 3. Finish

Tell the user, in a few lines:
- which services were configured and where each of their calls goes (local URL or remote);
- to start every local service, each on its local URL, and to restart anything already running;
- the setup steps the project's notes name for the services and checkouts used (patches: `D:/Projects/AgentTools/DevHub/Use-LocalPatches.ps1 -Repo <checkout>`);
- that user secrets load only with environment `Development`; profiles like `Azure.Development` or `DevAzure` don't see them.

## 4. Change the store

- New secret: add the value to `<store>/values.dev.json` (and `values.local.json` when it differs locally), then `"<config key>": "<value name>"` under the project in `map.json`.
- New call to another service: map its URL and key settings to `@<service>.url` and `@<service>.key`; the links `<service>-url` / `-key` live in `values.local.json` (local) and `values.dev.json` (dev).
- New project: needs a `UserSecretsId` (in the project, else add a conditional block to `D:/Projects/Directory.Build.props`; never edit the tracked `.csproj` for this), an entry in `map.json` (`<repo>/<path to csproj>`) and in the service's `configProjects` in `manifest.json`.
- New service: add a resource to `manifest.json` (`type` dotnet, `repo`, `path`, `launchProfile`, `configProjects`, `health`; see `DevHub.AppHost/README.md`); its links go to `values.local.json` (`<service>-url`, `<service>-key` when its launch settings or AppHost need one) and `values.dev.json`.
- Edit the JSON with a script that validates every reference before writing, then run `-DryRun -All` to check; `dotnet run --project D:/Projects/AgentTools/DevHub/DevHub.AppHost -- --manifest <manifest.json> --validate` checks the manifest itself.
