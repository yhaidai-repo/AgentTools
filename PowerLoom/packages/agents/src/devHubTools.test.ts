import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { AgentDefinition } from "@agenttools/config";
import type { DevHubClient } from "@powerloom/devhub";
import type { DataAccessLog } from "./DataAccessLog";
import { DEVHUB_INTEGRATION, createDevHubTools, stackOwner } from "./devHubTools";
import type { AgentDeps } from "./models/AgentDeps";
import type { DataAccessEntry } from "@powerloom/core";

const context = { vault: "work-projects", agentId: "tester", runId: 7, owner: "powerloom-run-7", taskId: "AT-1-001", pbiId: 1 };

function agentWith(devHub: boolean): AgentDefinition {
  return { capabilities: { webAccess: false, integrations: { [DEVHUB_INTEGRATION]: devHub } }, limits: { maxTurns: 40, timeoutMinutes: 20 } } as unknown as AgentDefinition;
}

function depsWith(client: Partial<DevHubClient> | null): { deps: AgentDeps; entries: DataAccessEntry[] } {
  const entries: DataAccessEntry[] = [];
  const log = { record: async (entry: DataAccessEntry) => { entries.push(entry); } } as unknown as DataAccessLog;
  const outside = { log, requests: { request: async () => ({ id: "HT-1-001", created: true }) } };
  const devHub = client ? { client: client as DevHubClient, url: "http://host.docker.internal:47811", buildUnpushedBranches: false } : null;

  return { deps: { outside, devHub } as unknown as AgentDeps, entries };
}

function toolNamed(deps: AgentDeps, name: string) {
  return createDevHubTools(deps, agentWith(true), context).find((tool) => tool.name === name)!;
}

describe("createDevHubTools", () => {
  it("gives no tools while the agent's switch or the vault's DevHub is off", () => {
    assert.equal(createDevHubTools(depsWith({}).deps, agentWith(false), context).length, 0);
    assert.equal(createDevHubTools(depsWith(null).deps, agentWith(true), context).length, 0);
  });

  it("gives the stack tools only when both are on: the browser is PowerLoom's own", () => {
    const names = createDevHubTools(depsWith({}).deps, agentWith(true), context).map((tool) => tool.name);

    assert.deepEqual(names, ["list_services", "start_stack", "stack_status", "stack_logs", "stop_stack", "start_service", "stop_service", "restart_service", "switch_dependency"]);
  });

  it("lists the services as a table and logs the call as a local stack read", async () => {
    const catalog = { name: "catalog", note: "Catalog AppHost", localUrl: "https://localhost:7456", consumesBus: false, configurable: [] };
    const background = { name: "pos-background", note: "jobs host", localUrl: null, consumesBus: true, configurable: ["workers"] };
    const services = async () => ({ ok: true as const, value: [catalog, background] });
    const { deps, entries } = depsWith({ services });

    const result = await toolNamed(deps, "list_services").handler({});

    assert.match(result.text, /\| catalog \| Catalog AppHost \| https:\/\/localhost:7456 \| no \| - \|/);
    assert.match(result.text, /\| pos-background \| jobs host \| \(no URL\) \| yes \| workers \|/);
    assert.equal(entries[0].kind, "localStack");
    assert.equal(entries[0].outcome, "ok");
  });

  it("passes the workers of a start to DevHub and names them in the access log", async () => {
    let sent: unknown = null;
    const start = async (request: unknown) => {
      sent = request;

      return { ok: true as const, value: null };
    };
    const ready = { phase: "ready", running: true, requestedServices: ["pos-background"], branch: null, startedAt: null, expiresAt: null, exitCode: null, owner: stackOwner(7), services: [{ name: "pos-background", running: true, url: null, log: null, errorLog: null, workers: ["ApiBatchProcessQueueWorker"] }], output: [] };
    const status = async () => ({ ok: true as const, value: ready as never });
    const { deps, entries } = depsWith({ start, status });
    const config = { "pos-background": { workers: { ApiBatchProcessQueueWorker: { RunAtStart: true, Cron: "15" } } } };

    const result = await toolNamed(deps, "start_stack").handler({ services: ["pos-background"], config });

    assert.deepEqual(sent, { services: ["pos-background"], branch: undefined, ttlMinutes: 30, owner: stackOwner(7), config });
    assert.match(result.text, /\| pos-background \| running \| \(no URL\) \| ApiBatchProcessQueueWorker \|/);
    assert.match(entries[0].request ?? "", /start pos-background with workers ApiBatchProcessQueueWorker/);
  });

  it("shows the workers asked for apart from the ones the host's check saw running", async () => {
    const service = { name: "pos-background", running: false, url: null, log: null, errorLog: null, workers: ["ProcessFileHistoryWorker"], workersSeen: ["PatientSyncJob", "ProcessFileHistoryWorker"], workerCheck: "failed: The host runs a worker that was not asked for: PatientSyncJob." };
    const stopped = { phase: "ready", running: true, requestedServices: ["pos-background"], branch: null, startedAt: null, expiresAt: null, exitCode: null, owner: stackOwner(7), services: [service], output: [] };
    const status = async () => ({ ok: true as const, value: stopped as never });
    const { deps } = depsWith({ status });

    const result = await toolNamed(deps, "stack_status").handler({});

    assert.match(result.text, /requested: ProcessFileHistoryWorker; seen running: PatientSyncJob, ProcessFileHistoryWorker; check: failed: The host runs a worker that was not asked for: PatientSyncJob./);
  });

  describe("start_stack's profile", () => {
    const ready = { phase: "ready", running: true, requestedServices: ["pvs-web"], branch: null, startedAt: null, expiresAt: null, exitCode: null, owner: stackOwner(7), services: [{ name: "pvs-web", running: true, url: "http://localhost:5001", log: null, errorLog: null }], output: [] };
    const status = async () => ({ ok: true as const, value: ready as never });

    it("passes a profile DevHub reports to DevHub as the environment, and names it in the access log", async () => {
      let sent: Record<string, unknown> = {};
      const start = async (request: Record<string, unknown>) => {
        sent = request;

        return { ok: true as const, value: null };
      };
      const profiles = async () => ({ ok: true as const, value: ["dev", "local-db", "onprem"] });
      const { deps, entries } = depsWith({ start: start as never, status, profiles });

      const result = await toolNamed(deps, "start_stack").handler({ services: ["pvs-web"], profile: "local-db" });

      assert.equal(sent.environment, "local-db");
      assert.match(result.text, /^Ready\./);
      assert.match(entries[0].request ?? "", /start pvs-web on profile local-db/);
    });

    it("sends no environment, and asks DevHub for no profiles, when none is named", async () => {
      let sent: Record<string, unknown> = {};
      let asked = 0;
      const start = async (request: Record<string, unknown>) => {
        sent = request;

        return { ok: true as const, value: null };
      };
      const profiles = async () => (asked++, { ok: true as const, value: ["dev"] });
      const { deps } = depsWith({ start: start as never, status, profiles });

      await toolNamed(deps, "start_stack").handler({ services: ["pvs-web"] });

      assert.equal("environment" in sent, false);
      assert.equal(asked, 0);
    });

    it("refuses a profile DevHub does not report, names the ones it does, and starts nothing", async () => {
      let started = 0;
      const start = async () => (started++, { ok: true as const, value: null });
      const profiles = async () => ({ ok: true as const, value: ["dev", "local-db"] });
      const { deps } = depsWith({ start, status, profiles });

      const result = await toolNamed(deps, "start_stack").handler({ services: ["pvs-web"], profile: "local-dbb" });

      assert.equal(result.isError, true);
      assert.match(result.text, /DevHub has no profile local-dbb: one of dev, local-db\. Nothing was started\./);
      assert.equal(started, 0);
    });

    it("answers DevHub's failure when the profiles can't be read, and starts nothing", async () => {
      let started = 0;
      const start = async () => (started++, { ok: true as const, value: null });
      const profiles = async () => ({ ok: false as const, message: "DevHub doesn't answer", denied: false });
      const { deps } = depsWith({ start, status, profiles });

      const result = await toolNamed(deps, "start_stack").handler({ services: ["pvs-web"], profile: "local-db" });

      assert.equal(result.isError, true);
      assert.match(result.text, /DevHub doesn't answer/);
      assert.equal(started, 0);
    });

    it("says when to use local-db in the tool's description and on the profile field", () => {
      const tool = toolNamed(depsWith({}).deps, "start_stack");
      const profile = (tool.input as Record<string, { description?: string }>).profile;

      assert.match(tool.description, /local-db/);
      assert.match(profile.description ?? "", /local-db/);
      assert.match(profile.description ?? "", /Local SQL/);
    });
  });

  describe("start_stack of a branch only PowerLoom has", () => {
    const sha = "f".repeat(40);
    const branches = [{ repo: { name: "api", catalogName: "API", remoteUrl: "x", defaultBranch: "main" }, branch: "feature/x", sha, base: "main" }];
    const ready = { phase: "ready", running: true, requestedServices: ["web"], branch: "feature/x", startedAt: null, expiresAt: null, exitCode: null, owner: stackOwner(7), services: [], output: [] };
    const status = async () => ({ ok: true as const, value: ready as never });

    function sourcesOf(events: string[], plan: unknown, imported: unknown = { ok: true, sources: [{ repo: "API", sha }] }) {
      return {
        plan: async () => (events.push("plan"), plan),
        import: async () => (events.push("import"), imported),
      } as never;
    }

    it("imports the branch after the plan and starts the stack with the sources it answered", async () => {
      const events: string[] = [];
      let sent: Record<string, unknown> = {};
      const start = async (request: Record<string, unknown>) => (events.push("start"), sent = request, { ok: true as const, value: null });
      const { deps } = depsWith({ start: start as never, status });
      const tool = createDevHubTools(deps, agentWith(true), context, sourcesOf(events, { kind: "import", branches })).find((entry) => entry.name === "start_stack")!;

      const result = await tool.handler({ services: ["web"], branch: "feature/x" });

      assert.deepEqual(events, ["plan", "import", "start"]);
      assert.deepEqual(sent.sources, [{ repo: "API", sha }]);
      assert.match(result.text, /^Ready\./);
    });

    it("sends no sources when the plan has nothing to import", async () => {
      const events: string[] = [];
      let sent: Record<string, unknown> = {};
      const start = async (request: Record<string, unknown>) => (sent = request, { ok: true as const, value: null });
      const { deps } = depsWith({ start: start as never, status });
      const tool = createDevHubTools(deps, agentWith(true), context, sourcesOf(events, { kind: "none" })).find((entry) => entry.name === "start_stack")!;

      await tool.handler({ services: ["web"], branch: "main-fix" });

      assert.equal("sources" in sent, false);
      assert.deepEqual(events, ["plan"]);
    });

    it("passes the checkouts the plan names to DevHub, each by its repo, and imports nothing for them", async () => {
      const events: string[] = [];
      let sent: Record<string, unknown> = {};
      const start = async (request: Record<string, unknown>) => (sent = request, { ok: true as const, value: null });
      const { deps } = depsWith({ start: start as never, status });
      const checkouts = [{ repo: "API", hostPath: "D:/api-wt/feature/x" }, { repo: "web", hostPath: "D:/web" }];
      const tool = createDevHubTools(deps, agentWith(true), context, sourcesOf(events, { kind: "none", checkouts })).find((entry) => entry.name === "start_stack")!;

      await tool.handler({ services: ["web"], branch: "feature/x" });

      assert.deepEqual(sent.checkouts, { API: "D:/api-wt/feature/x", web: "D:/web" });
      assert.deepEqual(events, ["plan"]);
    });

    it("sends the checkouts beside the imported sources, and none when the plan names none", async () => {
      let sent: Record<string, unknown> = {};
      const start = async (request: Record<string, unknown>) => (sent = request, { ok: true as const, value: null });
      const { deps } = depsWith({ start: start as never, status });
      const withBoth = { kind: "import", branches, checkouts: [{ repo: "web", hostPath: "D:/web" }] };
      const startWith = (plan: unknown) => createDevHubTools(deps, agentWith(true), context, sourcesOf([], plan)).find((entry) => entry.name === "start_stack")!.handler({ services: ["web"], branch: "feature/x" });

      await startWith(withBoth);

      assert.deepEqual([sent.sources, sent.checkouts], [[{ repo: "API", sha }], { web: "D:/web" }]);

      await startWith({ kind: "none", checkouts: [] });

      assert.equal("checkouts" in sent, false);
    });

    it("answers the refusal as it is, before the lease, the import and the start", async () => {
      const events: string[] = [];
      const refusal = { text: "feature/x of api exists only in PowerLoom's runner. Nothing was started.", isError: true, refusal: "off" };
      const start = async () => (events.push("start"), { ok: true as const, value: null });
      const { deps, entries } = depsWith({ start, status });
      const leased: string[] = [];
      const withLeases = { ...deps, devHubLeases: { acquire: async () => (leased.push("lease"), { ok: true }) } } as unknown as AgentDeps;
      const tool = createDevHubTools(withLeases, agentWith(true), context, sourcesOf(events, { kind: "refused", result: refusal })).find((entry) => entry.name === "start_stack")!;

      const result = await tool.handler({ services: ["web"], branch: "feature/x" });

      assert.equal(result.isError, true);
      assert.match(result.text, /Nothing was started\./);
      assert.deepEqual(events, ["plan"]);
      assert.deepEqual(leased, []);
      assert.equal(entries[0].outcome, "refused");
    });

    it("answers DevHub's refusal of the import and starts nothing", async () => {
      const events: string[] = [];
      const start = async () => (events.push("start"), { ok: true as const, value: null });
      const { deps } = depsWith({ start, status });
      const imported = { ok: false, result: { text: "DevHub did not take feature/x of api: no. Nothing was started.", isError: true } };
      const tool = createDevHubTools(deps, agentWith(true), context, sourcesOf(events, { kind: "import", branches }, imported)).find((entry) => entry.name === "start_stack")!;

      const result = await tool.handler({ services: ["web"], branch: "feature/x" });

      assert.equal(result.isError, true);
      assert.deepEqual(events, ["plan", "import"]);
    });
  });

  it("stops only as the run's owner", async () => {
    let owner = "";
    const stop = async (name: string) => {
      owner = name;

      return { ok: true as const, value: { output: ["Stopped catalog"] } };
    };

    const result = await toolNamed(depsWith({ stop }).deps, "stop_stack").handler({});

    assert.equal(owner, stackOwner(7));
    assert.match(result.text, /^Stopped\./);
  });

  describe("the project argument", () => {
    const ready = { phase: "ready", running: true, requestedServices: ["site"], branch: null, startedAt: null, expiresAt: null, exitCode: 0, owner: stackOwner(7), services: [], output: [], project: "other" };
    const answer = <T>(value: T) => async () => ({ ok: true as const, value });

    // A client whose calls are recorded with the project it was asked about.
    function projects(calls: string[], project = "default"): Partial<DevHubClient> {
      const record = <T>(name: string, value: T) => async () => (calls.push(`${name} ${project}`), { ok: true as const, value });

      return {
        forProject: ((name: string) => projects(calls, name)) as never,
        services: record("services", []) as never,
        status: record("status", ready) as never,
        logs: record("logs", { service: "site", lines: [] }) as never,
        start: record("start", null) as never,
        stop: record("stop", { output: [] }) as never,
        startService: record("startService", null) as never,
        stopService: record("stopService", null) as never,
        restartService: record("restartService", null) as never,
        switchDependency: record("switchDependency", null) as never,
        profiles: answer(["dev"]) as never,
      };
    }

    const inputs: [string, Record<string, unknown>, string][] = [
      ["list_services", {}, "services"],
      ["start_stack", { services: ["site"] }, "start"],
      ["stack_status", {}, "status"],
      ["stack_logs", { service: "site" }, "logs"],
      ["stop_stack", {}, "stop"],
      ["start_service", { service: "site" }, "startService"],
      ["stop_service", { service: "site" }, "stopService"],
      ["restart_service", { service: "site" }, "restartService"],
      ["switch_dependency", { service: "site", dependency: "api", target: "dev" }, "switchDependency"],
    ];

    it("is optional on every tool: without it DevHub's default project is asked", async () => {
      for (const [name, input, call] of inputs) {
        const calls: string[] = [];

        await toolNamed(depsWith(projects(calls)).deps, name).handler(input);

        assert.equal(calls[0], `${call} default`, name);
      }
    });

    it("logs another project's resource under the project's name", async () => {
      const { deps, entries } = depsWith(projects([]));

      await toolNamed(deps, "restart_service").handler({ service: "site", project: "other" });
      await toolNamed(deps, "stack_status").handler({});

      assert.deepEqual(entries.map((entry) => entry.resource), ["other: site", "stack"]);
    });

    it("asks about the named project on every call of every tool, and names it in the access log", async () => {
      for (const [name, input, call] of inputs) {
        const calls: string[] = [];
        const { deps, entries } = depsWith(projects(calls));

        await toolNamed(deps, name).handler({ ...input, project: "other" });

        assert.equal(calls[0], `${call} other`, name);
        assert.deepEqual(calls.filter((entry) => !entry.endsWith(" other")), [], name);
        assert.match(entries[0].request ?? "", /in project other/, name);
      }
    });
  });

  describe("the service tools", () => {
    const api = { name: "api", running: true, url: "http://localhost:1", log: null, errorLog: null, state: "Running", health: "Healthy", targets: { orders: "dev" } };
    const worker = { name: "worker", running: false, url: null, log: null, errorLog: null, state: "FailedToStart", health: null, targets: {} };
    const statusOf = (phase: string, exitCode: number, output: string[] = []) => async () => ({
      ok: true as const,
      value: { phase, running: true, requestedServices: ["api"], branch: null, startedAt: null, expiresAt: null, exitCode, owner: stackOwner(7), services: [api, worker], output } as never,
    });

    it("starts a service as the run's owner and waits for it", async () => {
      const sent: string[] = [];
      const startService = async (service: string, owner: string) => (sent.push(`${service} ${owner}`), { ok: true as const, value: null });
      const { deps, entries } = depsWith({ startService, status: statusOf("ready", 0) });

      const result = await toolNamed(deps, "start_service").handler({ service: "api" });

      assert.deepEqual(sent, [`api ${stackOwner(7)}`]);
      assert.match(result.text, /^Started api\./);
      assert.match(result.text, /\| api \| running \| http:\/\/localhost:1 \| - \| orders=dev \|/);
      assert.match(result.text, /\| worker \| stopped \(FailedToStart\) \|/);
      assert.equal(entries[0].request, "start service api");
    });

    it("says that the others keep running when an operation failed, with DevHub's output", async () => {
      const restartService = async () => ({ ok: true as const, value: null });
      const { deps } = depsWith({ restartService, status: statusOf("ready", 1, ["Not ready: api (FailedToStart)."]) });

      const result = await toolNamed(deps, "restart_service").handler({ service: "api" });

      assert.equal(result.isError, true);
      assert.match(result.text, /^It did not work; the other services keep running\./);
      assert.match(result.text, /Not ready: api/);
    });

    it("says when the stack did not come back", async () => {
      const startService = async () => ({ ok: true as const, value: null });
      const { deps } = depsWith({ startService, status: statusOf("failed", 1) });

      const result = await toolNamed(deps, "start_service").handler({ service: "api" });

      assert.equal(result.isError, true);
      assert.match(result.text, /^The stack did not come back/);
    });

    it("switches a dependency as the run's owner", async () => {
      let sent: unknown = null;
      const switchDependency = async (service: string, change: unknown) => (sent = { service, change }, { ok: true as const, value: null });
      const { deps, entries } = depsWith({ switchDependency: switchDependency as never, status: statusOf("ready", 0) });

      const result = await toolNamed(deps, "switch_dependency").handler({ service: "api", dependency: "orders", target: "dev" });

      assert.deepEqual(sent, { service: "api", change: { dependency: "orders", target: "dev", owner: stackOwner(7) } });
      assert.match(result.text, /^api: orders now points at dev\./);
      assert.equal(entries[0].request, "switch orders of api to dev");
    });

    describe("switching a dependency to local", () => {
      const catalogOf = (...names: string[]) => async () => ({ ok: true as const, value: names.map((name) => ({ name, note: null, localUrl: null, consumesBus: false, configurable: [] })) });
      const switchCalls: unknown[] = [];
      const switchDependency = (async (service: string, change: unknown) => (switchCalls.push({ service, change }), { ok: true as const, value: null })) as never;

      it("refuses a service that DevHub can run but this stack doesn't, and switches nothing", async () => {
        switchCalls.length = 0;
        const { deps, entries } = depsWith({ switchDependency, status: statusOf("ready", 0), services: catalogOf("api", "worker", "orders") });

        const result = await toolNamed(deps, "switch_dependency").handler({ service: "api", dependency: "orders", target: "local" });

        assert.equal(result.isError, true);
        assert.equal(result.text, "orders isn't in your stack, so there is no local orders to point at: nothing was switched. Start it first with start_service orders, then switch.");
        assert.equal(switchCalls.length, 0);
        assert.equal(entries[0].outcome, "refused");
      });

      it("goes on when the dependency's service runs in the stack", async () => {
        switchCalls.length = 0;
        const { deps } = depsWith({ switchDependency, status: statusOf("ready", 0), services: catalogOf("api", "worker") });

        const result = await toolNamed(deps, "switch_dependency").handler({ service: "api", dependency: "worker", target: "local" });

        assert.match(result.text, /^api: worker now points at local\./);
        assert.equal(switchCalls.length, 1);
      });

      it("leaves a dependency DevHub doesn't list as a service to DevHub", async () => {
        switchCalls.length = 0;
        const { deps } = depsWith({ switchDependency, status: statusOf("ready", 0), services: catalogOf("api") });

        await toolNamed(deps, "switch_dependency").handler({ service: "api", dependency: "payments-gateway", target: "local" });

        assert.equal(switchCalls.length, 1);
      });
    });

    it("answers DevHub's refusal at once, without waiting", async () => {
      let asked = 0;
      const startService = async () => ({ ok: false as const, message: "No stack runs for shop: start one first (POST /stack).", denied: false });
      const status = async () => (asked++, { ok: false as const, message: "unused", denied: false });
      const { deps } = depsWith({ startService, status });

      const result = await toolNamed(deps, "start_service").handler({ service: "api" });

      assert.equal(result.isError, true);
      assert.match(result.text, /No stack runs/);
      assert.equal(asked, 0);
    });

    it("stops one service as the run's owner and answers once DevHub has stopped it", async () => {
      let sent = "";
      const stopService = async (service: string, owner: string) => (sent = `${service} ${owner}`, { ok: true as const, value: null });

      const result = await toolNamed(depsWith({ stopService, status: statusOf("ready", 0) }).deps, "stop_service").handler({ service: "worker" });

      assert.equal(sent, `worker ${stackOwner(7)}`);
      assert.match(result.text, /^Stopped worker; the other services keep running\./);
      assert.match(result.text, /\| worker \| stopped/);
    });

    it("says that a service could not be stopped, with DevHub's output", async () => {
      const stopService = async () => ({ ok: true as const, value: null });
      const { deps } = depsWith({ stopService, status: statusOf("ready", 1, ["worker is still Stopping; try again when it has settled."]) });

      const result = await toolNamed(deps, "stop_service").handler({ service: "worker" });

      assert.equal(result.isError, true);
      assert.match(result.text, /still Stopping/);
    });
  });

  it("says a move DevHub refused left the stack as it was", async () => {
    const start = async () => ({ ok: true as const, value: null });
    const status = async () => ({
      ok: true as const,
      value: { phase: "ready", running: true, requestedServices: ["web"], branch: null, startedAt: null, expiresAt: null, exitCode: 1, owner: stackOwner(7), services: [], output: ["Branch 'x' not found"] } as never,
    });

    const result = await toolNamed(depsWith({ start, status }).deps, "start_stack").handler({ services: ["web"], branch: "x" });

    assert.equal(result.isError, true);
    assert.match(result.text, /^DevHub did not move the stack there; it still runs as before\./);
  });

  it("hands a refused token to the access request flow", async () => {
    const status = async () => ({ ok: false as const, message: "DevHub refused the token.", denied: true });
    const { deps, entries } = depsWith({ status });

    const result = await toolNamed(deps, "stack_status").handler({});

    assert.equal(result.isError, true);
    assert.equal(entries[0].outcome, "denied");
    assert.match(result.text, /HT-1-001/);
  });
});
