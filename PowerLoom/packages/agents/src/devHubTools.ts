import type { AgentDefinition } from "@agenttools/config";
import type { ToolDefinition } from "@agenttools/runtime";
import { waitForStack, type DevHubAnswer, type StackServiceState, type StackStatus, type StackWait, type StartStackRequest } from "@powerloom/devhub";
import { ownerPrefix } from "@powerloom/sandbox";
import { toMarkdownTable } from "@powerloom/sql";
import { z } from "zod";
import type { AgentDeps } from "./models/AgentDeps";
import type { DevHubAccess } from "./models/DevHubAccess";
import type { OutsideAccessContext, OutsideResource } from "@powerloom/core";
import type { OutsideToolResult } from "./models/OutsideToolResult";
import type { WaitTexts } from "./models/WaitTexts";
import { defineOutsideTool } from "./outsideAccess";
import { acquireDevHub } from "./devHubLease";
import { missingLocalDependency } from "./devHubSwitchCheck";
import { DEV_HUB_SOURCES } from "./devHubSources/devHubSources";
import type { DevHubSources } from "./devHubSources/models/DevHubSources";
import { readPcCheckoutsGranted } from "./pcCheckouts/readPcCheckoutsGrant";
import type { PcCheckoutBuild } from "./devHubSources/models/PcCheckoutBuild";

// "localStack": the stored key from before the rename to DevHub (2026-10-14): agents' saved switches keep working.
export const DEVHUB_INTEGRATION = "localStack";
// DevHub knows a stack started by a run under this prefix plus the run id, behind the stack's own ownerPrefix().
export const RUN_OWNER_PREFIX = "powerloom-run-";
// A chat session's stack (user decision 2026-10-24: a chat is not a run); the MCP server stops it with the session.
export const CHAT_OWNER_PREFIX = "powerloom-chat-";

// A start builds and starts up to five apps; past this the tool hands back and the agent checks stack_status. The same
// for one service's start, restart or switch.
const START_WAIT_MS = 6 * 60_000;
const POLL_MS = 5_000;
// The stack outlives the run by this much at most when nothing stops it (DevHub's own clock).
const TTL_MARGIN_MINUTES = 10;
const DEFAULT_LOG_LINES = 200;
const MAX_LOG_LINES = 2_000;
const FAILURE_OUTPUT_LINES = 40;
// A log's text is cut here so one chatty service can't fill the agent's context (as for SQL answers).
const MAX_ANSWER_CHARS = 60_000;
const PLAIN_STOPPED_STATES = ["NotStarted", "Finished", "Exited"];

// The DevHub tools (user decision 2026-10-13), for an agent with the integration switched on in its Config while
// its vault's DevHub is on: start a chain of the vault's services on the Windows host (DevHub),
// pointed at each other, read their logs and stop them. The browser that drives them is PowerLoom's own since
// 2026-10-30 (browser/browserToolset.ts). A stack belongs to the run that started it; the runner stops it when the run
// ends. Every call goes to the data access log.
export function createDevHubTools(deps: AgentDeps, agent: AgentDefinition, context: OutsideAccessContext, sources: DevHubSources = DEV_HUB_SOURCES): ToolDefinition<any>[] {
  const isOn = agent.capabilities.integrations?.[DEVHUB_INTEGRATION] === true;

  if (!isOn || !deps.devHub) {
    return [];
  }

  const access = deps.devHub;
  const owner = context.owner;

  return [
    listServicesTool(deps, context, access),
    startStackTool(deps, context, access, owner, agent.limits.timeoutMinutes + TTL_MARGIN_MINUTES, sources, readPcCheckoutsGranted(agent)),
    stackStatusTool(deps, context, access, owner),
    stackLogsTool(deps, context, access),
    stopStackTool(deps, context, access, owner),
    startServiceTool(deps, context, access, owner),
    stopServiceTool(deps, context, access, owner),
    restartServiceTool(deps, context, access, owner),
    switchDependencyTool(deps, context, access, owner),
  ];
}

// What every run's owner name of this stack starts with: the sweeps match by it.
export function runOwnerPrefix(): string {
  return `${ownerPrefix()}${RUN_OWNER_PREFIX}`;
}

// What every chat session's owner name of this stack starts with.
export function chatOwnerPrefix(): string {
  return `${ownerPrefix()}${CHAT_OWNER_PREFIX}`;
}

// The runner stops the run's stack by this name when the run ends.
export function stackOwner(runId: number): string {
  return `${runOwnerPrefix()}${runId}`;
}

// The MCP server stops the session's stack by this name when the session ends.
export function chatOwner(sessionId: string): string {
  return `${chatOwnerPrefix()}${sessionId}`;
}

const PROJECT_INPUT = z.string().trim().min(1).optional().describe("The DevHub project, when it is not DevHub's default one: each project has its own services and its own stack. Leave it out unless the task names another project");

const SERVICE_INPUT = z.string().min(1).describe("A service name from list_services, e.g. orders-consumer");

// The same access, asked about one project.
function projectAccess(access: DevHubAccess, project: string | undefined): DevHubAccess {
  return project ? { ...access, client: access.client.forProject(project) } : access;
}

// How the access log names the project: nothing for the default one.
function inProject(project: string | undefined): string {
  return project ? ` in project ${project}` : "";
}

function listServicesTool(deps: AgentDeps, context: OutsideAccessContext, access: DevHubAccess) {
  return defineOutsideTool(deps.outside, context, {
    name: "list_services",
    annotations: { readOnly: true },
    description: "List the services that can run locally (web apps, background hosts, message consumers, …): name, what it is, local URL, whether it consumes the message bus (then a local RabbitMQ is added), and what start_stack's config may set for it.",
    input: { project: PROJECT_INPUT },
    resource: (input) => resourceOf(access, "catalog", input.project),
    request: (input) => `list services${inProject(input.project)}`,
    handler: async (input) => {
      const answer = await projectAccess(access, input.project).client.services();

      if (!answer.ok) {
        return failure(answer);
      }

      const rows = answer.value.map((service) => [service.name, service.note ?? "", service.localUrl ?? "(no URL)", service.consumesBus ? "yes" : "no", service.configurable.join(", ") || "-"]);

      return { text: toMarkdownTable(["Service", "What", "Local URL", "Consumes bus", "Config"], rows), rows: rows.length };
    },
  });
}

const WORKER_INPUT = z.object({
  RunAtStart: z.boolean().optional().describe("Run once as the host starts"),
  Cron: z.string().optional().describe("How often: a cron expression, or a number of seconds like \"15\""),
  DegreeOfParallelism: z.number().int().positive().optional(),
}).describe("The worker's fields to change; the rest keep the host's defaults");

const CONFIG_INPUT = z.record(z.string().min(1), z.object({
  workers: z.record(z.string().min(1), WORKER_INPUT).optional().describe("Background workers to run, by name as the host's workerConfigs.json names them; the host runs no other worker"),
})).optional().describe("Per configurable service (the Config column of list_services): what to set for this stack. A background host without workers runs none of them, so name the worker a case waits on, with RunAtStart and a short Cron");

const PROFILE_INPUT = z.string().trim().min(1).optional().describe("The values profile the stack's other dependencies come from: one DevHub reports, e.g. dev or local-db. Leave it out for dev (the shared Azure dev environment, with its dev SQL). Use local-db when the demo or test must run on the local copy of the SQL database, the one the vault's Local SQL (sql_execute) changes, e.g. to see data you seeded there; the services of the stack then read and write that copy, not dev SQL. The profile is checked against the ones DevHub reports before anything starts");

function startStackTool(deps: AgentDeps, context: OutsideAccessContext, access: DevHubAccess, owner: string, ttlMinutes: number, sources: DevHubSources, readsPcCheckouts: boolean) {
  return defineOutsideTool(deps.outside, context, {
    name: "start_stack",
    annotations: { readOnly: false },
    description: "Start a chain of local services pointed at each other (every other dependency stays on the shared environment, or on the values `profile` you name) and wait until they are ready, up to 6 minutes. A project runs one stack at a time; it stops when the run or chat session that started it ends. Calling it again while your stack runs, with another branch or profile, moves the stack there: it restarts with the services it already had, the new ones and your dependency switches. Add single services with start_service. Pick names with list_services. Name `profile` local-db to run the stack on the local SQL database copy instead of dev SQL; leave it out otherwise.",
    input: {
      services: z.array(z.string().min(1)).min(1).describe("Service names from list_services, e.g. [\"web\", \"orders-consumer\"]"),
      branch: z.string().optional().describe("Run this branch's code (its worktree per repo); leave out for the main checkouts. A branch only PowerLoom has (not pushed) is sent to DevHub as it is when the vault allows it; the answer says when it is refused"),
      strictBranch: z.boolean().optional().describe("Refuse fallback to a different branch; required by demonstration guides"),
      config: CONFIG_INPUT,
      profile: PROFILE_INPUT,
      project: PROJECT_INPUT,
    },
    resource: (input) => resourceOf(access, input.services.join(","), input.project),
    request: (input) => `start ${input.services.join(", ")}${input.branch ? ` on ${input.branch}` : ""}${input.profile ? ` on profile ${input.profile}` : ""}${workersRequested(input.config)}${inProject(input.project)}`,
    handler: async (input) => {
      const unknown = await unknownProfile(access, input.profile);

      if (unknown) {
        return unknown;
      }

      const project = projectAccess(access, input.project);
      const plan = await sources.plan(deps, project, context, input.branch, readsPcCheckouts);

      if (plan.kind === "refused") {
        return plan.result;
      }

      const lease = await acquireDevHub(deps, access, owner);

      if (!lease.ok) {
        return { text: lease.reason, isError: true };
      }

      const imported = plan.kind === "import" ? await sources.import(deps, project, plan.branches) : { ok: true as const, sources: [] };

      if (!imported.ok) {
        return imported.result;
      }

      const started = await project.client.start({ services: input.services, branch: input.branch, ttlMinutes, owner, config: input.config, ...(input.profile ? { environment: input.profile } : {}), ...(input.strictBranch ? { strictBranch: true } : {}), ...(imported.sources.length > 0 ? { sources: imported.sources } : {}), ...checkoutsToBuild(plan.checkouts) });

      if (!started.ok) {
        return failure(started);
      }

      return withPlanNotes(startResult(await settledStack(project)), plan.notes ?? []);
    },
  });
}

// Where the code of a repo came from (Read PC checkouts: a PC checkout, uncommitted edits, files left out), after the stack's answer.
function withPlanNotes(result: OutsideToolResult, notes: string[]): OutsideToolResult {
  return notes.length === 0 ? result : { ...result, text: `${result.text}\n\n${notes.join("\n")}` };
}

// DevHub takes the checkouts to build as repo to PC folder; it knows a repo by the catalog's name too, as for an import.
function checkoutsToBuild(builds: PcCheckoutBuild[] = []): Pick<StartStackRequest, "checkouts"> {
  return builds.length > 0 ? { checkouts: Object.fromEntries(builds.map((build) => [build.repo, build.hostPath])) } : {};
}

// A profile DevHub doesn't report is refused here, before the lease is taken or anything starts, with the ones it does report.
async function unknownProfile(access: DevHubAccess, profile: string | undefined): Promise<OutsideToolResult | null> {
  if (!profile) {
    return null;
  }

  const reported = await access.client.profiles();

  if (!reported.ok) {
    return failure(reported);
  }

  return reported.value.includes(profile) ? null : { text: `DevHub has no profile ${profile}: one of ${reported.value.join(", ")}. Nothing was started.`, isError: true, refusal: `Unknown profile ${profile}.` };
}

// The workers a start names, for the access log: "with workers A, B".
function workersRequested(config: z.infer<typeof CONFIG_INPUT>): string {
  const workers = Object.values(config ?? {}).flatMap((service) => Object.keys(service.workers ?? {}));

  return workers.length > 0 ? ` with workers ${workers.join(", ")}` : "";
}

function stackStatusTool(deps: AgentDeps, context: OutsideAccessContext, access: DevHubAccess, owner: string) {
  return defineOutsideTool(deps.outside, context, {
    name: "stack_status",
    annotations: { readOnly: true },
    description: "Show the local stack: phase (starting, ready, failed, …), whose it is, each service with its URL, whether it runs and what its switchable dependencies point at.",
    input: { project: PROJECT_INPUT },
    resource: (input) => resourceOf(access, "stack", input.project),
    request: (input) => `status${inProject(input.project)}`,
    handler: async (input) => {
      const answer = await projectAccess(access, input.project).client.status();

      if (!answer.ok) {
        return failure(answer);
      }

      return { text: statusText(answer.value, owner) };
    },
  });
}

function stackLogsTool(deps: AgentDeps, context: OutsideAccessContext, access: DevHubAccess) {
  return defineOutsideTool(deps.outside, context, {
    name: "stack_logs",
    annotations: { readOnly: true },
    description: "Read the last lines of a running service's log (or its error log). Logs can hold connection strings: don't copy secrets into your output.",
    input: {
      service: z.string().min(1).describe("A service of the stack, e.g. orders-consumer"),
      lines: z.number().int().min(1).max(MAX_LOG_LINES).optional().describe(`How many lines from the end (default ${DEFAULT_LOG_LINES})`),
      error: z.boolean().optional().describe("Read the error log (stderr) instead"),
      project: PROJECT_INPUT,
    },
    resource: (input) => resourceOf(access, input.service, input.project),
    request: (input) => `${input.error ? "error log" : "log"} of ${input.service}, ${input.lines ?? DEFAULT_LOG_LINES} lines${inProject(input.project)}`,
    handler: async (input) => {
      const answer = await projectAccess(access, input.project).client.logs(input.service, input.lines ?? DEFAULT_LOG_LINES, input.error ?? false);

      if (!answer.ok) {
        return failure(answer);
      }

      return cutText(answer.value.lines.join("\n"), answer.value.lines.length);
    },
  });
}

function stopStackTool(deps: AgentDeps, context: OutsideAccessContext, access: DevHubAccess, owner: string) {
  return defineOutsideTool(deps.outside, context, {
    name: "stop_stack",
    annotations: { readOnly: false },
    description: "Stop the local stack this run or chat session started (every service and container, e.g. the local RabbitMQ). Stop it as soon as your checks are done.",
    input: { project: PROJECT_INPUT },
    resource: (input) => resourceOf(access, "stack", input.project),
    request: (input) => `stop${inProject(input.project)}`,
    handler: async (input) => {
      const answer = await projectAccess(access, input.project).client.stop(owner);

      if (!answer.ok) {
        return failure(answer);
      }

      return { text: ["Stopped.", ...answer.value.output.slice(-FAILURE_OUTPUT_LINES)].join("\n") };
    },
  });
}

function startServiceTool(deps: AgentDeps, context: OutsideAccessContext, access: DevHubAccess, owner: string) {
  return defineOutsideTool(deps.outside, context, {
    name: "start_service",
    annotations: { readOnly: false },
    description: "Start one more service (and what it depends on) in the local stack this run or chat session started, and wait until it is ready. The other services keep running.",
    input: { service: SERVICE_INPUT, project: PROJECT_INPUT },
    resource: (input) => resourceOf(access, input.service, input.project),
    request: (input) => `start service ${input.service}${inProject(input.project)}`,
    handler: async (input) => {
      const project = projectAccess(access, input.project);

      return serviceResult(project, await project.client.startService(input.service, owner), `Started ${input.service}.`);
    },
  });
}

function stopServiceTool(deps: AgentDeps, context: OutsideAccessContext, access: DevHubAccess, owner: string) {
  return defineOutsideTool(deps.outside, context, {
    name: "stop_service",
    annotations: { readOnly: false },
    description: "Stop one service of the local stack this run or chat session started and wait until it is stopped; the others keep running. Use stop_stack to stop everything.",
    input: { service: SERVICE_INPUT, project: PROJECT_INPUT },
    resource: (input) => resourceOf(access, input.service, input.project),
    request: (input) => `stop service ${input.service}${inProject(input.project)}`,
    handler: async (input) => {
      const project = projectAccess(access, input.project);
      const answer = await project.client.stopService(input.service, owner);

      return serviceResult(project, answer, `Stopped ${input.service}; the other services keep running.`, `Still stopping ${input.service}`);
    },
  });
}

function restartServiceTool(deps: AgentDeps, context: OutsideAccessContext, access: DevHubAccess, owner: string) {
  return defineOutsideTool(deps.outside, context, {
    name: "restart_service",
    annotations: { readOnly: false },
    description: "Restart one service of your local stack (it is built again first), or start it when it is stopped, and wait until it is ready. Only this service restarts.",
    input: { service: SERVICE_INPUT, project: PROJECT_INPUT },
    resource: (input) => resourceOf(access, input.service, input.project),
    request: (input) => `restart service ${input.service}${inProject(input.project)}`,
    handler: async (input) => {
      const project = projectAccess(access, input.project);

      return serviceResult(project, await project.client.restartService(input.service, owner), `Restarted ${input.service}.`);
    },
  });
}

function switchDependencyTool(deps: AgentDeps, context: OutsideAccessContext, access: DevHubAccess, owner: string) {
  return defineOutsideTool(deps.outside, context, {
    name: "switch_dependency",
    annotations: { readOnly: false },
    description: "Point one dependency of a service in your local stack at another target, e.g. its calls to `orders` at the local service or at the shared dev one. Only this service restarts. stack_status shows each service's switchable dependencies and their current targets.",
    input: {
      service: SERVICE_INPUT,
      dependency: z.string().min(1).describe("The dependency to switch, as stack_status names it in the service's Targets"),
      target: z.string().min(1).describe("The target to use: local (the dependency's service must be in your stack: start_service it first), or the stack's environment such as dev"),
      project: PROJECT_INPUT,
    },
    resource: (input) => resourceOf(access, input.service, input.project),
    request: (input) => `switch ${input.dependency} of ${input.service} to ${input.target}${inProject(input.project)}`,
    handler: async (input) => {
      const project = projectAccess(access, input.project);
      const missing = await missingLocalDependency(project.client, input.dependency, input.target);

      if (missing !== null) {
        return { text: missing, isError: true, refusal: missing };
      }

      const answer = await project.client.switchDependency(input.service, { dependency: input.dependency, target: input.target, owner });

      return serviceResult(project, answer, `${input.service}: ${input.dependency} now points at ${input.target}.`);
    },
  });
}

// DevHub accepted the operation (or refused it at once): wait until it has carried it out. `stillAt` says what is
// going on when the wait runs out.
async function serviceResult(access: DevHubAccess, accepted: DevHubAnswer<unknown>, done: string, stillAt = "Still starting"): Promise<OutsideToolResult> {
  if (!accepted.ok) {
    return failure(accepted);
  }

  return waitResult(await settledStack(access), {
    done,
    waiting: stillAt,
    failed: "It did not work; the other services keep running.",
    lost: "The stack did not come back and everything it ran was stopped.",
  });
}

function settledStack(access: DevHubAccess): Promise<DevHubAnswer<StackWait>> {
  return waitForStack(() => access.client.status(), { timeoutMs: START_WAIT_MS, pollMs: POLL_MS });
}

function startResult(answer: DevHubAnswer<StackWait>): OutsideToolResult {
  const phase = answer.ok ? answer.value.status.phase : "failed";

  return waitResult(answer, {
    done: "Ready.",
    waiting: "Still starting",
    failed: "DevHub did not move the stack there; it still runs as before.",
    lost: `The stack did not start (${phase}); everything it started was stopped.`,
  });
}

// DevHub's stack once it left `starting`: ready with exit code 0 worked, ready with another code failed and left the
// stack running, any other phase lost it.
function waitResult(answer: DevHubAnswer<StackWait>, texts: WaitTexts): OutsideToolResult {
  if (!answer.ok) {
    return failure(answer);
  }

  const { status, timedOut } = answer.value;

  if (timedOut) {
    return { text: `${texts.waiting} after ${START_WAIT_MS / 60_000} minutes; check again with stack_status.\n\n${statusText(status, status.owner)}` };
  }

  if (status.phase !== "ready") {
    return failedResult(texts.lost, status);
  }

  if (status.exitCode) {
    return failedResult(texts.failed, status);
  }

  return { text: `${texts.done}\n\n${statusText(status, status.owner)}` };
}

function failedResult(reason: string, status: StackStatus): OutsideToolResult {
  return { text: `${reason}\n\n${statusText(status, status.owner)}\n\nLast output:\n${status.output.slice(-FAILURE_OUTPUT_LINES).join("\n")}`, isError: true };
}

function statusText(status: StackStatus, owner: string | null): string {
  const whose = status.owner === null ? "not started by an agent" : status.owner === owner ? "yours" : `started by ${status.owner}`;
  const header = `Phase: ${status.phase}; ${status.running ? "running" : "not running"}; ${whose}${status.project ? `; project ${status.project}` : ""}${status.branch ? `; branch ${status.branch}` : ""}${status.expiresAt ? `; stops by ${status.expiresAt}` : ""}`;

  if (status.services.length === 0) {
    return header;
  }

  const rows = status.services.map((service) => [service.name, stateOf(service), service.url ?? "(no URL)", workersOf(service), targetsOf(service)]);

  return `${header}\nStrict branch: ${status.strictBranch === true}\nRuntime build identity: ${JSON.stringify(status.buildIdentity ?? {})}\n\n${toMarkdownTable(["Service", "State", "URL", "Workers", "Targets"], rows)}`;
}

// "running" or "stopped", with the AppHost's state or health when it says more than that.
function stateOf(service: StackServiceState): string {
  if (service.running) {
    return service.health && service.health !== "Healthy" ? `running (${service.health})` : "running";
  }

  const saysMore = service.state !== undefined && !PLAIN_STOPPED_STATES.includes(service.state);

  return saysMore ? `stopped (${service.state})` : "stopped";
}

function targetsOf(service: StackServiceState): string {
  const targets = Object.entries(service.targets ?? {}).map(([dependency, target]) => `${dependency}=${target}`);

  return targets.length > 0 ? targets.join(", ") : "-";
}

function workersOf(service: StackServiceState): string {
  if (!service.workers) {
    return "-";
  }

  const requested = service.workers.length > 0 ? service.workers.join(", ") : "none";

  return service.workerCheck ? `requested: ${requested}; seen running: ${seenWorkersOf(service)}; check: ${service.workerCheck}` : requested;
}

function seenWorkersOf(service: StackServiceState): string {
  return service.workersSeen && service.workersSeen.length > 0 ? service.workersSeen.join(", ") : "none";
}

function failure(answer: { message: string; denied: boolean }): OutsideToolResult {
  return { text: answer.message, isError: true, denied: answer.denied };
}

function cutText(text: string, rows: number): OutsideToolResult {
  const cut = text.length > MAX_ANSWER_CHARS ? `\n\n[cut at ${MAX_ANSWER_CHARS} of ${text.length} characters: ask for fewer lines]` : "";

  return { text: `${text.slice(0, MAX_ANSWER_CHARS)}${cut}`, rows, truncated: cut.length > 0 };
}

// Another project's resource is another resource: the access log and a request for access name it with the project.
function resourceOf(access: DevHubAccess, resource: string, project: string | undefined): OutsideResource {
  return { kind: "localStack", resource: project ? `${project}: ${resource}` : resource, target: access.url };
}
