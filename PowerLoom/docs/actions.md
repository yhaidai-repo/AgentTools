# Your own actions

An **action** is one tool with a contract: a name, a description, a checked input and a declared effect. PowerLoom's
built-in tools are actions (`pbi.list` is the tool `pbi_list`), and a vault can add its own: a small TypeScript program
that PowerLoom checks, builds and runs with [Deno](https://deno.com), one new process for each call. An agent or a chat
gets it only after you grant it.

## Start from the example
A vault added in PowerLoom gets `actions/echo-pbi/`: it takes a PBI id and answers the PBI's title and pipeline status.
Its source is [`templates/vault/actions/echo-pbi`](../templates/vault/actions/echo-pbi). A vault added before this
example existed doesn't have it: copy that folder into the vault's `actions/`.

1. Ask a chat on the vault to run `actions_list`: it builds the vault's actions and shows each one, or why it failed.
2. In the web app, open **Agents → (the agent) → Config → Access → Custom actions**, switch the action on and save. For chats,
   that agent is the chat agent.
3. Open a new chat on the vault, or run the agent. The tool is `custom_echo-pbi`.

## Folder layout
```
<vault>/actions/<name>/
  action.json     the manifest
  index.ts        the entry (any .ts file of the folder, named by "entry")
  …               more files of the action, if it needs them
```
- One folder is one action. A folder without `action.json` is ignored, and so are hidden entries of `actions/`. A plain
  file or a link in `actions/` is reported as an error.
- The folder holds plain files only (no links): at most 200 files, 200 folders and 5 MB.
- Code files are UTF-8, with a lower-case extension and no short (8.3) names such as `HELPER~1.TS`.
- `deno.json` of the action or the vault has no say in the build, and `tsconfig.json` / `jsconfig.json` are left out.

## The manifest: `action.json`
Every field is required and no other field is allowed. The schema is
[`manifestSchema.ts`](../packages/actions/src/loader/manifestSchema.ts).

| Field | Rules |
|---|---|
| `name` | The folder's name. A lower-case letter first, then letters and digits, joined by `-` or `.` (no `_`); at most 41 characters; not a built-in action's name |
| `version` | Non-empty text, shown in Config |
| `description` | Non-empty, at most 2000 characters. People read it before granting; agents read it to decide when to call |
| `entry` | A `.ts` file of the folder, relative to it (`index.ts` or `./index.ts`) |
| `effect` | `read`, `write` or `destructive`. `read` allows no `writes`; a destructive built-in under `writes` needs `destructive` |
| `needsPersonYes` | `true` or `false`: see [A person's yes](#a-persons-yes) |
| `reads` | At most 20 built-in actions of effect read that the script calls, each one [callable](#which-built-ins-an-action-may-call) |
| `writes` | At most 20 built-in actions that write or destroy that the script calls, each one callable |
| `hosts` | At most 20 outside hosts, `host` (every port) or `host:port`. No wildcards, no internal hosts: names without a dot, `.internal`, `.local`, `.localhost`, `.localdomain`, `.home.arpa`, `.lan`, `.svc`, and loopback, private or link-local addresses |
| `secrets` | At most 20 secret names, no duplicates. A name is 1 to 100 letters and digits, with spaces, `.`, `_` or `-` between them |
| `timeoutSeconds` | Above 0, at most 120 |

## The script
```ts
import { defineAction, z } from "@powerloom/action-sdk";

await defineAction({
  input: z.object({ id: z.number().int().positive().describe("The PBI's id") }),
  async run(context, { id }) {
    return context.call("pbi.list", { search: String(id) });
  },
});
```
- The entry calls `defineAction({ input, run })`. `z` is [zod](https://zod.dev), taken from the SDK.
- `input` is a `z.object` with named fields. Its JSON Schema is what the tool shows, so describe each field. A top-level
  record or discriminated union is a build error. The input is checked before the script starts and again by your schema
  in the script, so refinements apply.
- `run` returns an **outcome**: `{ ok: true, value }` or `{ ok: false, error }`. Return the error for what you expect
  (not found, bad input); a thrown error also ends as an error outcome with its message.
- `context.actor`, `context.vault` and `context.runId` (`null` in a chat) say who called.
- `context.call(action, input)` asks PowerLoom to run a built-in, named with dots (`pbi.list`). It answers an outcome;
  the value is JSON (dates are strings). It runs as the caller, with every `vault` input set to the action's vault.
- `context.secret(name)` gives the value of a secret listed in `secrets`. It throws for any other name.
- Run with `--describe`, the script prints the input's JSON Schema and stops. The build uses this, so top-level code
  runs at build time too: keep it to definitions.

Type definitions and the wire protocol are in [`packages/action-sdk`](../packages/action-sdk/src).

## What a script may and may not do
**While it runs**, Deno is started with `--no-prompt --no-remote --deny-import --no-npm --no-config --no-lock
--deny-read --deny-write --deny-env --deny-run --deny-ffi --deny-sys`
([`denoArguments.ts`](../packages/actions/src/denoArguments.ts)):

- no files, environment variables, other programs, native libraries or system information;
- network only to the declared `hosts`, and none at all without any;
- PowerLoom only through `context.call`, never over the network.

**When it is built**, the loader refuses:

- an import of anything but `@powerloom/action-sdk` and the folder's own code or JSON files, by a relative path with the
  extension (`./helper.ts`). `import "zod"`, `npm:`, `jsr:` and URLs are refused;
- `import()`, `require`, `import.meta`, `eval`, `Function`, `Worker`, `process`, reading `.constructor`,
  `Deno.Command` / `run` / `dlopen` / `spawn…`, and `Deno`, `globalThis`, `self` or `global` used as a value
  (`Deno.args` is fine, `const d = Deno` is not);
- code that doesn't pass `deno check`.

The build check is a list of known forms; what bounds a running script is the deny flags.

## Which built-ins an action may call
The one list is [`builtInAccess.ts`](../packages/agents/src/userActions/builtInAccess.ts): `OWN_VAULT` and
`without(…)` entries are allowed on the action's vault (a `without` input may not be set), `SHARED_READ` entries are
allowed, everything else is refused, as is a built-in the list doesn't name. A manifest that lists a refused one under
`reads` or `writes` doesn't load: `"<name>" isn't callable from user actions: <why>.` A `without` input is refused
when the script sets it.

A built-in a script calls answers as it does in a chat, in an agent run too: the rules a run's agent has for its own
calls (what `failure.report`, `codeRules.read` or `vault.registers` take and answer) don't apply to a script.

| Refused | Why |
|---|---|
| Addressed by a PBI, item, task, review, flow, run or schedule id (`pbi.read`, `task.get`, …) | The id can be another vault's. Use a list of your vault and pick the row, as `echo-pbi` does with `pbi.list` |
| Reaches every vault (logs, traces, status, dead letters) | An action is kept to its vault |
| Changes what every vault shares (agents, skills, global settings) | The same |
| Changes settings, security controls or the agents' code rules; removes or cleans up a vault | These are a person's to change |
| Can start agent work (create or sync a task, flow, schedule or review) | Nobody asked for that work |
| `sql.*` | It queries whichever database the call names, without a grant |
| `agent.get`, `actions.list` | It shows every vault's grants and spend; it would build actions from inside an action |

## Loading and build errors
PowerLoom builds a vault's actions when a chat session opens on it, when a run starts on it, and on `actions_list`.
`actions_list` answers within a few seconds and says `stillBuilding` while a build runs. A broken folder doesn't stop
the others. Builds and build failures are cached by the folder's content, so a retry needs a change in the folder.

## Grants
- An action is **off** until a person switches it on for an agent, per vault, in that agent's Config under **Custom
  actions**. Only that page grants: no tool or chat can.
- The page lists what the action declares. Read it before switching it on. A new action appears there after the vault
  loaded it once.
- The grant covers `effect`, `needsPersonYes`, `writes`, `hosts` and `secrets`. Changing one of them shows **changed
  since granted**, and the action isn't offered until you grant it again. Saving the page with the switch off removes
  the grant.
- Changing the code, `version`, `description` or `reads` keeps the grant. So an action with hosts can start reading more
  of the vault and sending it to the same host: review changes to an action you granted.
- Every call checks the stored grant again, so taking it away works at once. An open chat keeps the build it opened
  with: open a new chat to run changed code.

## Where a granted action is offered
| Caller | Gets |
|---|---|
| A chat (the chat agent's grant) | Every granted action of the session's vault |
| An agent run | Every granted action of the task's vault, writing ones included |
| An agent session started by another run | Only reads that need no yes |

## A person's yes
With `needsPersonYes: true`, PowerLoom asks before each call and shows the action and what it declares.

- **Chat:** a Run / Cancel question in the chat app, open for 5 minutes. An app that can't show it gets an open question
  in the vault instead: answer it in PowerLoom, then let the chat call the action again with the same input.
- **Agent run:** an Approve / Reject question on the task, with the input; the task waits. The next run is told the
  answer and calls with the same input.

An answer given in PowerLoom allows one call: the same action, the same code, the same input, by the same caller. A
rejection stands for the task (in a chat it is told once, and a later call asks again). An input over 10,000 characters
can't be asked about there.

## Limits
| Limit | Value |
|---|---|
| Time for a call, built-in calls included | `timeoutSeconds`, at most 120 |
| Script memory (V8 heap) | 256 MB; buffers and typed arrays are outside it |
| Everything written to stdout, the result included | 1 MB |
| stderr kept | 64 KB |
| Built-in calls in one call, refused ones counted | 20 |
| Described input schema | 64 KB |
| One build command / loading one vault | 60 seconds / 300 seconds |

A call that fails or runs out of time ends the process. A built-in call that was still running may have completed, and
the error names it.

## Secrets and logging
- Secrets come by name from DevHub on the host (the vault's DevHub must be on and running) at each call. A missing one
  fails the call before the script starts. Never put a secret in the action folder.
- Secret values are replaced with `[redacted]` in the result, and a built-in call whose input holds one is refused.
- Each call writes one row to the data access log with the action and its hosts, without input or result.

## Known gaps
- **Repeats are not safe by themselves.** PowerLoom gives each write a repeat key, but nothing honours it yet.
  `fact.propose` and `failure.report` drop a repeat on their own and a closed record can't be closed again;
  `pbi.create`, `www.create` and `register.add` write a second record.
- **Encoded secrets pass redaction:** a script that sends a secret on as base64, or split in parts, is not caught.
- **Hosts are judged by name:** a public name that resolves to a private address is allowed.
- **What a script prints is not shown** to the caller or on any page: put what you need into the result or the error.
