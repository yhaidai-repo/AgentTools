---
name: dev-local-run
description: Configure PVS.Internal, PVS or VAPI services for a local run on this machine with the DevSecrets tool (D:/Projects/AgentTools/DevSecrets, values in D:/Projects/dev-secrets). Writes the services' .NET user secrets and routes their calls to the other services run locally (key "dev") and to remote Azure dev instances for everything else. Use when the user asks to configure/prepare/set up a project or service (Signals, Patients, Verifications, BFF, Mappings, Configuration, PVS portal/API/internal API/background, VAPI) for local run or debugging, to run several services locally together, to point one service at a local or remote instance of another, to switch to local or remote infrastructure, or to add a secret, key, project or service to the store.
---

# Configure a local run

Tool: `D:/Projects/AgentTools/DevSecrets` (scripts, hooks, patches, the AppHost, `README.md`; in the AgentTools git repo, no secrets).
Project files: `D:/Projects/dev-secrets/projects/<key>/manifest.json` (the services: what each starts, ports, readiness, dependencies, hooks) and `map.json` beside it (config key → value name, or a call to a service). Scripts take the project from `DEV_SECRETS_PROJECT`, or the only folder there.
Values: `D:/Projects/dev-secrets/values.*.json` (outside git; never copy them into AgentTools). Read the tool's `README.md` when something here is not enough.
Never print, copy into chat or commit a secret value. Show key names, value names, hosts only.

## 1. Translate the request into services

| Service | What runs | Local URL |
|---|---|---|
| `signals` | Signals AppHost (ApiService + Deno runner) | https://localhost:7456 |
| `patients` | Patients AppHost / Patients.App | https://localhost:7058 |
| `verifications` | Verifications ApiService | https://localhost:7561 |
| `bff` | BFF.Aggregators.Api | https://localhost:7107 |
| `mappings` | Mappings AppHost | https://localhost:7021 |
| `configuration` | PVS.Internal.Configuration | https://localhost:7213 |
| `pvs-web` | PVS.Clients.WebClient.Core (portal; `Program.cs` hard-codes the port) | http://localhost:5001 |
| `pvs-api` | PVS.API.Core | http://localhost:9977 |
| `pvs-internal-api` | PVS.Internal.API.Core | https://localhost:7266 |
| `pvs-background` | PVS.BackgroundServiceHostCore (jobs, saga) | – |
| `pvs-transaction-consumer`, `pvs-failed-transaction-consumer`, `pvs-patient-processing-consumer`, `pvs-verification-delta-consumer`, `pvs-failed-verification-delta-consumer`, `pvs-scheduler` | one PVS consumer each | – |
| `rabbitmq` | local RabbitMQ container (added automatically for consumers) | rabbitmq://localhost:5673/pvs-local |
| `vapi` | VAPI.Api (+ X12Transfer) | http://localhost:15788 |

The `manifest.json` is the source of truth; re-read it if the table seems out of date.

- "Configure Signals for a local run" → `-Local signals` (all dependencies remote).
- "Run Signals and Verifications locally" → `-Local signals,verifications` (Signals calls the local Verifications API).
- "Portal against my local Signals" → `-Local pvs-web,signals`.
- "Use local database" → `-Values local-db` (`values.local-db.json`: the local database values). `-Values local` holds local links, Redis and RabbitMQ names, no database. Local storage or bus → check that the values file has the override, else ask for it. Environments are `values.<env>.json`: `dev` (default), `local`, `local-db`.
- A service name you can't map → ask; don't guess.

## 2. Run

```powershell
D:/Projects/AgentTools/DevSecrets/Use-DevSecrets.ps1 -Local <services> -DryRun
D:/Projects/AgentTools/DevSecrets/Use-DevSecrets.ps1 -Local <services>
```

Dry-run first and show the `[calls: …=local|remote]` lines. Run the real write without asking when the request was clear; it only touches the listed services' user secrets and keeps a `secrets.json.bak`.
If the script reports problems, it wrote nothing: fix the store (step 4) or tell the user which value is missing.

### Run the services, not only configure them

When the services must actually run (a test, a check, "start X and Y"), run the project's AppHost with its manifest (the engine DevHub uses). A shell call may start a new process, so run the `DEVHUB_*` lines and `aspire start` in one call:

```powershell
$env:DEVHUB_MANIFEST   = "D:/Projects/dev-secrets/projects/<key>/manifest.json"
$env:DEVHUB_VALUES_DIR = "D:/Projects/dev-secrets"
aspire start --apphost D:/Projects/AgentTools/DevSecrets/DevHub.AppHost --non-interactive --nologo
```

Then start each service, once per service (its dependencies start with it):

```powershell
aspire resource <service> start --apphost D:/Projects/AgentTools/DevSecrets/DevHub.AppHost
```

Status, logs and stop:

```powershell
& "D:/Projects/AgentTools/DevSecrets/DevHub.AppHost/Scripts/state.ps1" -AppHost D:/Projects/AgentTools/DevSecrets/DevHub.AppHost -Name <service>,<service>
aspire logs <service> --tail 200 --apphost D:/Projects/AgentTools/DevSecrets/DevHub.AppHost
aspire resource <service> stop --apphost D:/Projects/AgentTools/DevSecrets/DevHub.AppHost    # every started service, dependencies included
aspire stop --apphost D:/Projects/AgentTools/DevSecrets/DevHub.AppHost
```

- `aspire resource … start` does not mean ready: repeat the status call until each service is running and healthy, and read the log of one that fails. A failure leaves the others running.
- Only the named services and their dependencies run; there is no services filter for `aspire start`.
- Values environment: set `$env:DEVHUB_ENV` in the `aspire start` call (`local` = local links, Redis and RabbitMQ; `local-db` = local database, `values.local-db.json`); without it the manifest's `defaultEnvironment` (PVS: `dev`).
- Branch: the AppHost creates no worktree and switches no branch. Point it at an existing checkout or worktree: `$env:DEVHUB_REPOS = '{"<repo>": "<folder>"}'` in the `aspire start` call.
- Background workers (`pvs-background` runs none by default): `$env:DEVHUB_CONFIG` = a JSON file such as `{"pvs-background": {"workers": {"<Worker>": {"RunAtStart": true}}}}`.
- If the AppHost ended before `pvs-background` was stopped, its workers file stays replaced: run `D:/Projects/AgentTools/DevSecrets/hooks/Restore-WorkerConfig.ps1 -Resource pvs-background`.
- Don't run a project by hand while DevHub runs it (fixed ports). Don't paste the dashboard link `aspire start` prints or logs: they can hold secrets.

Config goes in as environment variables, so this does not touch user secrets; the manifest's hooks handle the patches and Deno cache. Always stop the services and the AppHost when done. PVS services need the VPN. Read the README's "Start a local stack" before changing this.

## 3. Finish

Tell the user, in a few lines:
- which services were configured and where each of their calls goes (local URL or remote);
- to start every local service, each on the URL from the table, and to restart anything already running;
- for `signals` on Windows: `DENO_TLS_CA_STORE=system` must be set as a user environment variable (they set it, you don't) and the runner patch must be applied in that checkout: `D:/Projects/AgentTools/DevSecrets/Use-LocalPatches.ps1 -Repo <checkout>` (run it for a new worktree; without `-Repo` it uses the current directory's checkout).
- for `signals` in a checkout or worktree: the Deno dependency cache (`DenoScripts/vendor`, git-ignored) must be complete, because the runner starts Deno with `--cached-only`. Check `vendor/jsr.io/@std` has `log`; if not, run `deno install --frozen --entrypoint main.ts` in `Signals/src/PVS.Signals.Runner.Deno/DenoScripts` (downloads the locked packages from jsr.io). Symptom: "JSR package manifest for '@std/log' failed to load … --cached-only is specified".
- for `signals` in a fresh worktree: run `dotnet build Signals/src/PVS.Signals.AppHost/PVS.Signals.AppHost.csproj` once from the command line (restores and builds). Visual Studio can't restore `Signals/libs/PVS.IntegrationEvents.*` there or build `Signals/libs/PVS.IntegrationEvents.*` there because the solutions don't include those projects (NU1105 "Unable to find project information", then CS0006 "Metadata file … could not be found").
- User secrets load only with environment `Development`; profiles like `Azure.Development` or `DevAzure` don't see them.

## 4. Change the store

- New secret: add the value to `D:/Projects/dev-secrets/values.dev.json` (and `values.local.json` when it differs locally), then `"<config key>": "<value name>"` under the project in `map.json`.
- New call to another service: map its URL and key settings to `@<service>.url` and `@<service>.key`; the links `<service>-url` / `-key` live in `values.local.json` (local) and `values.dev.json` (dev).
- New project: needs a `UserSecretsId` (in the project, else add a conditional block to `D:/Projects/Directory.Build.props`; never edit the tracked `.csproj` for this), an entry in `map.json` (`<repo>/<path to csproj>`) and in the service's `configProjects` in `manifest.json`.
- New service: add a resource to `manifest.json` (`type` dotnet, `repo`, `path`, `launchProfile`, `configProjects`, `health`; see `DevHub.AppHost/README.md`); its links go to `values.local.json` (`<service>-url`, `<service>-key` = `dev` when its launch settings or AppHost use that) and `values.dev.json`.
- Edit the JSON with a script that validates every reference before writing, then run `-DryRun -All` to check; `dotnet run --project D:/Projects/AgentTools/DevSecrets/DevHub.AppHost -- --manifest <manifest.json> --validate` checks the manifest itself.
