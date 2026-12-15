import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it, mock } from "node:test";
import type { AzureMcpAnswer, AzureMcpStart, AzureMcpTool } from "@powerloom/azure";
import { AZURE_IDLE_STOP_MS } from "./OnDemandAzureServer";
import { SharedAzureServers } from "./SharedAzureServers";

const TOOL: AzureMcpTool = { name: "monitor_metrics_query", description: "", inputSchema: { properties: {}, required: [] }, readOnly: true };

class FakeServer {
  closed = false;
  closeCount = 0;
  calls: string[] = [];

  tools(): AzureMcpTool[] {
    return [TOOL];
  }

  async call(name: string): Promise<AzureMcpAnswer> {
    this.calls.push(name);

    return { ok: true, text: `answer of ${name}`, rows: null };
  }

  async close(): Promise<void> {
    this.closed = true;
    this.closeCount += 1;
  }
}

const options = (tenant: string): AzureMcpStart => ({ namespaces: ["monitor"], env: { AZURE_TENANT_ID: tenant } });

function pool(): { servers: SharedAzureServers<FakeServer>; started: FakeServer[] } {
  const started: FakeServer[] = [];
  const servers = new SharedAzureServers(async () => {
    const server = new FakeServer();

    started.push(server);

    return server;
  });

  return { servers, started };
}

async function idleStop(): Promise<void> {
  mock.timers.tick(AZURE_IDLE_STOP_MS);
  await new Promise((resolve) => setImmediate(resolve));
}

describe("SharedAzureServers", () => {
  beforeEach(() => mock.timers.enable({ apis: ["setTimeout"] }));
  afterEach(() => mock.timers.reset());

  it("starts one server per vault and hands the same one to every session", async () => {
    const { servers, started } = pool();
    const first = await servers.of("work-projects", options("t1"));
    const second = await servers.of("work-projects", options("t1"));

    assert.equal(first, second);
    assert.equal(started.length, 1);
    await servers.closeAll();
  });

  it("lets a caller that arrives while the server is still starting wait for the same start", async () => {
    const starts: Array<() => void> = [];
    const servers = new SharedAzureServers(() => new Promise<FakeServer>((resolve) => starts.push(() => resolve(new FakeServer()))));
    const early = servers.of("work-projects", options("t1"));
    const late = servers.of("work-projects", options("t1"));

    assert.equal(starts.length, 1);
    starts[0]();
    assert.equal(await early, await late);
    await servers.closeAll();
  });

  it("keeps a server per vault", async () => {
    const { servers, started } = pool();

    await servers.of("work-projects", options("t1"));
    await servers.of("personal-projects", options("t1"));

    assert.equal(started.length, 2);
    await servers.closeAll();
  });

  it("starts a new server and closes the old one when the sign-in changed", async () => {
    const { servers, started } = pool();

    await servers.of("work-projects", options("t1"));
    await servers.of("work-projects", options("t2"));
    await new Promise((resolve) => setImmediate(resolve));

    assert.equal(started.length, 2);
    assert.equal(started[0].closed, true);
    assert.equal(started[1].closed, false);
    await servers.closeAll();
  });

  it("forgets a first start that failed, so the next caller tries again", async () => {
    let attempts = 0;
    const servers = new SharedAzureServers(async () => {
      attempts += 1;

      if (attempts === 1) {
        throw new Error("npx failed");
      }

      return new FakeServer();
    });

    await assert.rejects(servers.of("work-projects", options("t1")), /npx failed/);
    await servers.of("work-projects", options("t1"));

    assert.equal(attempts, 2);
    await servers.closeAll();
  });

  it("closes every server when the host stops", async () => {
    const { servers, started } = pool();

    await servers.of("work-projects", options("t1"));
    await servers.of("personal-projects", options("t1"));
    await servers.closeAll();

    assert.deepEqual(started.map((server) => server.closed), [true, true]);
  });

  it("closes the process after the idle time and keeps listing the tools", async () => {
    const { servers, started } = pool();
    const server = await servers.of("work-projects", options("t1"));

    await idleStop();

    assert.equal(started[0].closed, true);
    assert.deepEqual(server.tools(), [TOOL]);
    assert.equal(await servers.of("work-projects", options("t1")), server);
    assert.equal(started.length, 1);
  });

  it("keeps the process while calls arrive within the idle time", async () => {
    const { servers, started } = pool();
    const server = await servers.of("work-projects", options("t1"));

    mock.timers.tick(AZURE_IDLE_STOP_MS - 1000);
    await server.call("monitor_metrics_query", {});
    mock.timers.tick(AZURE_IDLE_STOP_MS - 1000);
    await new Promise((resolve) => setImmediate(resolve));

    assert.equal(started[0].closed, false);
    await servers.closeAll();
  });

  it("starts the process again on the next call after an idle stop", async () => {
    const { servers, started } = pool();
    const server = await servers.of("work-projects", options("t1"));

    await idleStop();
    const answer = await server.call("monitor_metrics_query", {});

    assert.deepEqual(answer, { ok: true, text: "answer of monitor_metrics_query", rows: null });
    assert.equal(started.length, 2);
    assert.deepEqual(started[1].calls, ["monitor_metrics_query"]);
    await servers.closeAll();
  });

  it("stops the restarted process after another idle time", async () => {
    const { servers, started } = pool();
    const server = await servers.of("work-projects", options("t1"));

    await idleStop();
    await server.call("monitor_metrics_query", {});
    await idleStop();

    assert.equal(started[1].closed, true);
  });

  it("starts the process once for calls that arrive together after an idle stop", async () => {
    const releases: Array<() => void> = [];
    const started: FakeServer[] = [];
    const servers = new SharedAzureServers(() => {
      const server = new FakeServer();

      started.push(server);

      return started.length === 1 ? Promise.resolve(server) : new Promise<FakeServer>((resolve) => releases.push(() => resolve(server)));
    });
    const server = await servers.of("work-projects", options("t1"));

    await idleStop();
    const answers = Promise.all([server.call("a", {}), server.call("b", {}), server.call("c", {})]);
    await new Promise((resolve) => setImmediate(resolve));

    assert.equal(releases.length, 1);
    releases[0]();
    await answers;

    assert.equal(started.length, 2);
    assert.deepEqual(started[1].calls, ["a", "b", "c"]);
    await servers.closeAll();
  });

  it("answers a call as failed when the restart fails and starts again on the next call", async () => {
    let attempts = 0;
    const started: FakeServer[] = [];
    const servers = new SharedAzureServers(async () => {
      attempts += 1;

      if (attempts === 2) {
        throw new Error("npx failed");
      }

      const server = new FakeServer();

      started.push(server);

      return server;
    });
    const server = await servers.of("work-projects", options("t1"));

    await idleStop();
    const failed = await server.call("monitor_metrics_query", {});
    const retried = await server.call("monitor_metrics_query", {});

    assert.deepEqual(failed, { ok: false, message: "The Azure MCP server failed: npx failed", denied: false });
    assert.equal(retried.ok, true);
    assert.equal(attempts, 3);
    await servers.closeAll();
  });

  it("does not stop the process while a call is running", async () => {
    let finish: () => void = () => undefined;
    const slow = new FakeServer();

    slow.call = (name) => new Promise((resolve) => (finish = () => resolve({ ok: true, text: name, rows: null })));
    const servers = new SharedAzureServers(async () => slow);
    const server = await servers.of("work-projects", options("t1"));
    const running = server.call("slow", {});

    mock.timers.tick(AZURE_IDLE_STOP_MS * 2);
    await new Promise((resolve) => setImmediate(resolve));

    assert.equal(slow.closed, false);
    finish();
    await running;
    await servers.closeAll();
  });

  it("keeps the same tool list across a restart", async () => {
    const { servers } = pool();
    const server = await servers.of("work-projects", options("t1"));

    await idleStop();
    await server.call("monitor_metrics_query", {});

    assert.deepEqual(server.tools(), [TOOL]);
    await servers.closeAll();
  });

  it("closes the old entry's stopped server handle when the sign-in changed: its calls fail and start nothing", async () => {
    const { servers, started } = pool();
    const old = await servers.of("work-projects", options("t1"));

    await idleStop();
    await servers.of("work-projects", options("t2"));
    await new Promise((resolve) => setImmediate(resolve));
    const answer = await old.call("monitor_metrics_query", {});

    assert.equal(answer.ok, false);
    assert.equal(started.length, 2);
    await servers.closeAll();
  });

  it("clears the idle timers when the host stops", async () => {
    const { servers, started } = pool();

    await servers.of("work-projects", options("t1"));
    await servers.closeAll();
    await idleStop();

    assert.equal(started[0].closeCount, 1);
  });

  it("closes a process that finishes starting after the server was closed", async () => {
    const releases: Array<() => void> = [];
    const started: FakeServer[] = [];
    const servers = new SharedAzureServers(() => {
      const server = new FakeServer();

      started.push(server);

      return started.length === 1 ? Promise.resolve(server) : new Promise<FakeServer>((resolve) => releases.push(() => resolve(server)));
    });
    const server = await servers.of("work-projects", options("t1"));

    await idleStop();
    const answer = server.call("a", {});
    await new Promise((resolve) => setImmediate(resolve));
    await servers.closeAll();
    releases[0]();

    assert.equal((await answer).ok, false);
    assert.equal(started[1].closed, true);
  });
});
