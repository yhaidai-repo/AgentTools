# DevHub.AppHost

One generic Aspire AppHost (SDK and CLI pinned at 13.5.3) that names no service. It reads a project's `manifest.json` (and the `map.json` beside it) and adds one resource per entry. Every resource starts by hand (`aspire resource <name> start`), with fixed ports and no Aspire proxy.

```powershell
dotnet tool install -g Aspire.Cli --version 13.5.3
```

```powershell
$env:DEVHUB_MANIFEST   = "<folder outside every repo>/projects/<key>/manifest.json"   # or: -- --manifest <file>
$env:DEVHUB_VALUES_DIR = "<folder with values.<environment>.json>"
aspire start --apphost DevHub/DevHub.AppHost --non-interactive --nologo
aspire resource orders-api start --apphost DevHub/DevHub.AppHost
aspire resource orders-api switch-catalog --value dev --apphost DevHub/DevHub.AppHost
./DevHub/DevHub.AppHost/Scripts/state.ps1
dotnet run --project DevHub/DevHub.AppHost --no-build -- --manifest <file> --validate   # check, print, stop
```

| Setting (argument, variable) | Meaning |
|---|---|
| `--manifest`, `DEVHUB_MANIFEST` | The manifest file. |
| `--values-env`, `DEVHUB_ENV` | The values environment (`values.<name>.json`); else the manifest's `defaultEnvironment`, else `local`. |
| `--values-dir`, `DEVHUB_VALUES_DIR`, `DEV_SECRETS_VALUES_DIR` | The folder of the values files (outside every repo): your dev-secrets store. No default; without it the AppHost refuses to start. |
| `--config`, `DEVHUB_CONFIG` | A JSON file with one object per resource: `{"host": {"workers": {...}, "environment": {"NAME": "value"}}}`. `environment` joins the resource's environment; hooks get the object as `DEVHUB_RESOURCE_CONFIG`. |
| `--tool-dir`, `DEVHUB_TOOL_DIR` | The folder `{toolDir}` stands for in hooks and mounts (default: the folder above this project). |
| `--repos`, `DEVHUB_REPOS` | A JSON object of repo name to folder that replaces the manifest's for this run (`{"orders": "D:/orders-wt/feature/x"}`). A repo the project doesn't have is refused. |
| `--validate` | Reads and checks the manifest and prints what it would run, then stops. Names, types and ports only. |

`samples/values.example/values.local.json.example` shows the shape of a values file (copy it to `values.local.json` in a folder outside every repo).

Hooks start child processes, builds start `dotnet`: set `NUGET_PACKAGES` and `NUGET_FALLBACK_PACKAGES` first when the home NuGet cache must stay untouched.

## Run by DevHub

DevHub runs one AppHost per project from its own copy of this folder (`%LOCALAPPDATA%/DevHub/apphosts/<key>`, with free dashboard ports on 127.0.0.1), so projects run side by side. It starts the AppHost with the settings above, drives it with `aspire describe`, `resource` and `logs`, and keeps what each stack should run in `<stack folder>/devhub-desired.json`. The default project is DevHub's `DevHub:ProjectDir` (stack folder `<values>/stack`); any other is `<values>/projects/<key>` (stack folder `<values>/stack/projects/<key>`). Every call below takes `project`.

| Call | What it does |
|---|---|
| `GET /services`, `GET /stack`, `GET /stack/logs/{service}?lines=&error=` | the project's services; phase, services with state, health and switch targets; a service's log (saved as the stack stops) |
| `GET /stacks` | every project with a stack, its phase and owner |
| `POST /stack {services, branch?, environment?, config?, strictBranch?, sources?, checkouts?, ttlMinutes?, owner?, project?}` | starts (202). While the owner's stack is ready, a start on another branch, environment, strict flag, source, config or checkout restarts the AppHost there and restores its services and switch choices |
| `DELETE /stack?owner=` | stops the services, then the AppHost |
| `POST /stack/services/{service}/start`, `/restart`, `/stop` (`?owner=`) | one service of the running stack (202) |
| `POST /stack/services/{service}/switch {dependency, target, owner?}` | waits until the service is settled, then switches it (202) |
| `POST /repos/import?repo=&base=&sha=` | a branch only PowerLoom's runner has; refused only while the stack starts or stops, never touches what a running stack builds from |

`checkouts` (`{"orders": "D:/orders-wt/feature/x"}`, repo by its `map.json` key or folder name; `branch` required) builds a repo from a checkout on this PC instead of its worktree. Each folder must be the top of a git checkout on that branch, with it and its git folders inside `DevHub:ReposRoot` (unset: the parent folders of the project's mapped checkouts) after resolving links, and of the same repository as the repo's mapped checkout (a worktree of it, the same `origin` URL, or a shared first commit). DevHub builds a copy (`<stack folder>/checkouts/<id>/<repo>`, a git repository of its own that borrows the checkout's objects): uncommitted and ignored files are in it; `bin`, `obj`, `node_modules`, `vendor`, `packages`, `dist`, `artifacts`, `.venv`, `.angular`, `.next`, `.vs`, `TestResults`, nested repositories and links are not (a folder with tracked files always is); a file that can't be read is skipped. What was left out is in the start's output. One copy is limited by `DevHub:CopyMaxMegabytes` (4096), `CopyMaxFiles` (200000) and `CopyMaxSeconds` (180, never more than `StartTimeoutSeconds`); a start that passes a limit fails, and the time the copies take counts inside the start timeout. Patches and the build run in the copy; the checkout is only read. The copy goes when the stack stops; a start naming checkouts takes a fresh one.

A stack's owner and time limit are in its state file and hold after DevHub restarts. A stop also ends whatever still runs from the project's AppHost folder (after a start that did not finish, it first waits `DevHub:AppHostGraceSeconds`, 15, for the AppHost to show itself). A failing Aspire CLI is answered with 503; a damaged state file with a problem that says to stop the stack. Log lines DevHub puts into a stack's output have the values of its redaction list cut out.

While a start, stop of a service, restart or switch runs, the phase is `starting`; it ends `ready` with `exitCode` 0, `ready` with 1 (it failed, the stack still runs) or `failed` (a failed start leaves nothing running).

## Manifest

Top level: `project`, `defaultEnvironment`, `repos` (repo name to folder, relative to the manifest; the repos of `map.json` are added, the manifest's win), `hooks` (named hook definitions), `external`, `resources`. Comments and trailing commas are allowed (the AppHost and the scripts read them; DevHub's UI refuses to save a file that has them, because it would drop them).

| Resource field | Meaning |
|---|---|
| `type` | `dotnet`, `node`, `deno`, `exe` or `container` |
| `note` | Free text, shown in DevHub. |
| `repo`, `path` | Repo key (without it the manifest folder) and what to start, relative to the repo: csproj (dotnet), package folder (node), Deno project folder (deno), command (exe), image `name:tag` (container). A resource without `path` is only configured: it never starts, others may call it. |
| `launchProfile` | dotnet only: the launch profile to run. Without it the profile is skipped and `port` is used. |
| `port`, `targetPort`, `extraPorts` | The published port; for a container the port inside it (default the same) and further named ports `{"management": {"port": 15673, "targetPort": 15672}}`. node, deno and exe get their port in `PORT`. Two resources must not share a port. |
| `args` | exe, deno and container arguments; for node `args[0]` is the package script (default `start`). |
| `health` | When the resource counts as ready. Every field that is set must hold: `url` (a path such as `/health` on the resource's own endpoint, alone; or a full URL or `@values:` reference, with `anyResponse` to accept any status), `log` (text the log shows), `process` (a process name), `tcp` (a localhost port). Nothing set: ready once started. |
| `configProjects` | Projects of `map.json` (`<repo>/<path to csproj>`) whose settings become the resource's environment (see below). |
| `env` | Further environment variables; `@values:<name>` reads a value of the run's environment, `@values:<environment>:<name>` of another one. Every `@values:` becomes a secret parameter: hidden in `aspire describe`, read when the resource starts. |
| `requiresEnv` | Environment variables that must hold a value when it starts (a user variable set with `setx` counts); the resource gets them too. |
| `dependsOn` | Resources that must be ready first. Starting a resource starts the ones it depends on that are not running. |
| `consumesBus`, `configurable` | Information for DevHub: the resource takes bus messages; what a start's config may set (`workers`). |
| `mounts` | Container bind mounts `{"source", "target", "readOnly"}`; `{toolDir}` and `{manifestDir}` are replaced. |
| `build` | dotnet: `true` by default. The project is built once, one at a time, before it starts (parallel builds of shared libraries collide). |

What runs when a resource starts, in this order (`StartPlan`): the paths exist (a missing repo or project stops only that resource, with a message), `requiresEnv` holds, the `beforeBuild` hooks, the build, the `beforeStart` hooks.
| `targets` | Switchable dependency: `{"catalog": {"default": "local", "common": {...}, "options": {"local": {...}, "dev": {...}}}}`. Two or more options give a `switch-<dependency>` command that restarts only that resource. Targets from `map.json` are added; the manifest wins. |
| `hooks` | `beforeBuild` (patch the source, record which source it is), `beforeStart` (after the build: what needs the build output, the identity check), `afterStart` (once ready), `afterStop`: hook names, or `{"name": ..., "path": ...}`. |

`external` entries (`name`, `url`, `health`) are dashboard nodes with an HTTP health check that are never started.

### Environment from map.json

For each project in `configProjects` the AppHost reads its `map.json` settings (`ConnectionStrings:db` becomes `ConnectionStrings__db`):

- a value name reads `@values:<name>` of the run's environment;
- a call `@orders.url` to another resource reads `orders-url`: from the `local` values while that resource runs here, else from the run's environment. It becomes a target `orders` with the options `local` and the run's environment, and a `switch-orders` command. The default is `auto`: the local option while the called resource is started in this AppHost, the environment otherwise (so an app calls a local gateway when one runs and the dev one when not). A `switch-orders` command pins one option for that resource until the AppHost restarts, whatever runs. A run in the `local` environment has one option and no switch;
- the resource's own link (`@orders.key` in a project of `orders`) always reads the `local` values;
- two projects of one resource must not read different things into one variable.

### Hooks

A hook is a command with arguments (`command`, `args`, `timeoutSeconds`, `oncePerRepo`; `reads`, required, lists the named values its script reads itself, `[]` for none, so DevHub's UI keeps them), run in the resource's repo folder (the manifest folder without a repo). Its output goes to the resource's log; an exit code other than 0, or running longer than `timeoutSeconds` (120, the process tree is then killed), stops the start. `oncePerRepo` hooks (patching a checkout) run once per repo and AppHost start while several resources of that repo start together; the others wait for that run.

```json
"hooks": { "deno-cache": { "command": "pwsh", "args": ["-NoProfile", "-File", "{toolDir}/hooks/Initialize-DenoCache.ps1", "-Path", "{path}"], "reads": [] } }
```

Tokens (`{path}` must stay inside the repo): `{toolDir}`, `{manifestDir}`, `{repoDir}`, `{resource}`, `{path}` (the reference's `path` under the repo, else the resource's own), `{launchProfile}`, `{valuesDir}`, `{environment}`. The process gets `DEVHUB_RESOURCE`, `DEVHUB_REPO_DIR`, `DEVHUB_ENVIRONMENT`, `DEVHUB_VALUES_DIR` and `DEVHUB_RESOURCE_CONFIG`. A line `devhub-env: NAME=VALUE` on its output adds that variable to the resource's environment for this start (only its name is logged).

## Code

| Folder | Holds |
|---|---|
| `Models` | The manifest records (one type per file). |
| `Manifest` | Loading, `map.json`, mapping settings to environment and targets, validation. |
| `Values` | `values.<environment>.json` with `$extends`, `@values:` references, secret parameters. |
| `Hosting` | One adder per type, shared wiring (ports, environment, targets, build, dependencies). |
| `Health`, `Hooks` | The health checks and the hook runner. |

Tests: `DevHub.AppHost.Tests` (`dotnet test`).
