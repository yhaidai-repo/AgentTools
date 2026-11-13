# DevHub.AppHost

One generic Aspire AppHost (SDK and CLI pinned at 13.5.3) that names no service. It reads a project's `manifest.json` (and the `map.json` beside it) and adds one resource per entry. Every resource starts by hand (`aspire resource <name> start`), with fixed ports and no Aspire proxy.

```powershell
dotnet tool install -g Aspire.Cli --version 13.5.3
```

```powershell
$env:DEVHUB_MANIFEST   = "<folder outside every repo>/projects/<key>/manifest.json"   # or: -- --manifest <file>
$env:DEVHUB_VALUES_DIR = "<folder with values.<environment>.json>"
aspire start --apphost DevSecrets/DevHub.AppHost --non-interactive --nologo
aspire resource orders-api start --apphost DevSecrets/DevHub.AppHost
aspire resource orders-api switch-catalog --value dev --apphost DevSecrets/DevHub.AppHost
./DevSecrets/DevHub.AppHost/Scripts/state.ps1
dotnet run --project DevSecrets/DevHub.AppHost --no-build -- --manifest <file> --validate   # check, print, stop
```

| Setting (argument, variable) | Meaning |
|---|---|
| `--manifest`, `DEVHUB_MANIFEST` | The manifest file. |
| `--values-env`, `DEVHUB_ENV` | The values environment (`values.<name>.json`); else the manifest's `defaultEnvironment`, else `local`. |
| `--values-dir`, `DEVHUB_VALUES_DIR` | The folder of the values files (outside every repo). |
| `--config`, `DEVHUB_CONFIG` | A JSON file with one object per resource: `{"host": {"workers": {...}, "environment": {"NAME": "value"}}}`. `environment` joins the resource's environment; hooks get the object as `DEVHUB_RESOURCE_CONFIG`. |
| `--tool-dir`, `DEVHUB_TOOL_DIR` | The folder `{toolDir}` stands for in hooks and mounts (default: the folder above this project). |
| `--validate` | Reads and checks the manifest and prints what it would run, then stops. Names, types and ports only. |

`samples/values.example/values.local.json.example` shows the shape of a values file (copy it to `values.local.json` in a folder outside every repo).

Hooks start child processes, builds start `dotnet`: set `NUGET_PACKAGES` and `NUGET_FALLBACK_PACKAGES` first when the home NuGet cache must stay untouched.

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

What runs when a resource starts, in this order (`StartPlan`): the paths exist (a missing repo or project stops only that resource, with a message), `requiresEnv` holds, the `beforeBuild` hooks, the build, the `beforeStart` hooks. The old runner patched, built, then started; so does this.
| `targets` | Switchable dependency: `{"catalog": {"default": "local", "common": {...}, "options": {"local": {...}, "dev": {...}}}}`. Two or more options give a `switch-<dependency>` command that restarts only that resource. Targets from `map.json` are added; the manifest wins. |
| `hooks` | `beforeBuild` (patch the source, record which source it is), `beforeStart` (after the build: what needs the build output, the identity check), `afterStart` (once ready), `afterStop`: hook names, or `{"name": ..., "path": ...}`. |

`external` entries (`name`, `url`, `health`) are dashboard nodes with an HTTP health check that are never started.

### Environment from map.json

For each project in `configProjects` the AppHost reads its `map.json` settings (`ConnectionStrings:db` becomes `ConnectionStrings__db`):

- a value name reads `@values:<name>` of the run's environment;
- a call `@orders.url` to another resource reads `orders-url`: from the `local` values while that resource runs here, else from the run's environment. It becomes a target `orders` with the options `local` and the run's environment, and a `switch-orders` command. The default is `auto`: the local option while the called resource is started in this AppHost, the environment otherwise (so an app calls a local BFF when one runs and the dev one when not). A `switch-orders` command pins one option for that resource until the AppHost restarts, whatever runs. A run in the `local` environment has one option and no switch;
- the resource's own link (`@orders.key` in a project of `orders`) always reads the `local` values;
- two projects of one resource must not read different things into one variable.

### Hooks

A hook is a command with arguments (`command`, `args`, `timeoutSeconds`, `oncePerRepo`), run in the resource's repo folder (the manifest folder without a repo). Its output goes to the resource's log; an exit code other than 0, or running longer than `timeoutSeconds` (120, the process tree is then killed), stops the start. `oncePerRepo` hooks (patching a checkout) run once per repo and AppHost start while several resources of that repo start together; the others wait for that run.

```json
"hooks": { "deno-cache": { "command": "pwsh", "args": ["-NoProfile", "-File", "{toolDir}/hooks/Initialize-DenoCache.ps1", "-Path", "{path}"] } }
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
