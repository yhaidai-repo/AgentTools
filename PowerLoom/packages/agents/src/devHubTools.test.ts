import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { AgentDefinition } from "@agenttools/config";
import type { DevHubClient } from "@powerloom/devhub";
import type { DataAccessLog } from "./DataAccessLog";
import { DEVHUB_INTEGRATION, createDevHubTools, stackOwner } from "./devHubTools";
import type { AgentDeps } from "./models/AgentDeps";
import type { DataAccessEntry } from "./models/DataAccessEntry";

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

    assert.deepEqual(names, ["list_services", "start_stack", "stack_status", "stack_logs", "stop_stack"]);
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

  it("hands a refused token to the access request flow", async () => {
    const status = async () => ({ ok: false as const, message: "DevHub refused the token.", denied: true });
    const { deps, entries } = depsWith({ status });

    const result = await toolNamed(deps, "stack_status").handler({});

    assert.equal(result.isError, true);
    assert.equal(entries[0].outcome, "denied");
    assert.match(result.text, /HT-1-001/);
  });
});
