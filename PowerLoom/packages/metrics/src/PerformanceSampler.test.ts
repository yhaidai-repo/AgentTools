import assert from "node:assert/strict";
import { it } from "node:test";
import { FINAL_FLUSH_LIMIT_MS, PerformanceSampler } from "./PerformanceSampler";
import { reportTargetOf } from "./reportTarget";

const NOW = Date.UTC(2030, 0, 1, 12, 0, 30);
const READING = { memoryBytes: 1000, cpuMs: 10, inProgress: 1 };

interface Sent {
  url: string;
  init: RequestInit;
}

function quietLog(): { warnings: string[]; lines: string[]; log: Pick<Console, "warn" | "log"> } {
  const warnings: string[] = [];
  const lines: string[] = [];

  return { warnings, lines, log: { warn: (message: string) => warnings.push(message), log: (message: string) => lines.push(message) } };
}

it("posts the minutes with the service token and without their version", async () => {
  const sent: Sent[] = [];
  const fetchStub = (async (url: string, init: RequestInit) => {
    sent.push({ url, init });

    return new Response(null, { status: 204 });
  }) as typeof fetch;
  const sampler = new PerformanceSampler({ service: "mcp", target: { url: "http://powerloom:8080/", token: "secret" }, read: async () => READING, fetch: fetchStub, now: () => NOW, log: quietLog().log });

  sampler.record(40);
  await sampler.flush();

  const body = JSON.parse(String(sent[0].init.body));

  assert.equal(sent[0].url, "http://powerloom:8080/api/status/performance/samples");
  assert.equal((sent[0].init.headers as Record<string, string>).authorization, "Bearer secret");
  assert.equal(body.service, "mcp");
  assert.deepEqual(Object.keys(body.samples[0]).sort(), ["cpuMs", "durationMs", "inProgress", "instanceId", "minute", "requests", "workingSetBytes"]);
  assert.equal(body.samples[0].requests, 1);
  assert.equal(body.samples[0].minute, "2030-01-01T12:00:00.000Z");
});

it("keeps the minutes while PowerLoom can't be reached, warns once and says when it takes them again", async () => {
  let isDown = true;
  const bodies: string[] = [];
  const fetchStub = (async (_url: string, init: RequestInit) => {
    if (isDown) {
      throw new TypeError("fetch failed");
    }

    bodies.push(String(init.body));

    return new Response(null, { status: 204 });
  }) as typeof fetch;
  const output = quietLog();
  const sampler = new PerformanceSampler({ service: "web", target: { url: "http://powerloom:8080", token: "" }, read: async () => READING, fetch: fetchStub, now: () => NOW, log: output.log });

  sampler.record(5);
  await sampler.flush();
  sampler.record(7);
  await sampler.flush();
  isDown = false;
  await sampler.flush();

  assert.equal(output.warnings.length, 1);
  assert.equal(output.lines.length, 1);
  assert.equal(JSON.parse(bodies[0]).samples[0].requests, 2);
});

it("counts a refused post as a failure, so the minutes stay for the next one", async () => {
  let status = 503;
  const bodies: string[] = [];
  const fetchStub = (async (_url: string, init: RequestInit) => {
    bodies.push(String(init.body));

    return new Response(null, { status });
  }) as typeof fetch;
  const sampler = new PerformanceSampler({ service: "flow", target: { url: "http://powerloom:8080", token: "" }, read: async () => READING, fetch: fetchStub, now: () => NOW, log: quietLog().log });

  sampler.record(3);
  await sampler.flush();
  status = 204;
  await sampler.flush();

  assert.equal(JSON.parse(bodies[1]).samples[0].requests, 1);
});

it("drops a batch PowerLoom refuses instead of sending it again", async () => {
  let clock = NOW;
  let status = 400;
  const bodies: string[] = [];
  const fetchStub = (async (_url: string, init: RequestInit) => {
    bodies.push(String(init.body));

    return new Response(null, { status });
  }) as typeof fetch;
  const output = quietLog();
  const sampler = new PerformanceSampler({ service: "mcp", target: { url: "http://powerloom:8080", token: "" }, read: async () => READING, fetch: fetchStub, now: () => clock, log: output.log });

  sampler.record(3);
  await sampler.flush();
  clock += 60_000;
  status = 204;
  sampler.record(4);
  await sampler.flush();

  const resent: { minute: string }[] = JSON.parse(bodies[1]).samples;

  assert.equal(output.warnings.length, 1);
  assert.match(output.warnings[0], /HTTP 400/);
  assert.deepEqual(resent.map((sample) => sample.minute), [new Date(clock - 30_000).toISOString()]);
});

it("doesn't throw when reading the container fails", async () => {
  const output = quietLog();
  const sampler = new PerformanceSampler({ service: "config", target: { url: "http://powerloom:8080", token: "" }, read: async () => { throw new Error("no cgroup"); }, now: () => NOW, log: output.log });

  await sampler.flush();

  assert.equal(output.warnings.length, 1);
});

it("is off with PERFORMANCE_METRICS=off or without POWERLOOM_URL", () => {
  assert.equal(reportTargetOf({ POWERLOOM_URL: "http://powerloom:8080", PERFORMANCE_METRICS: " OFF " }), null);
  assert.equal(reportTargetOf({ POWERLOOM_SERVICE_TOKEN: "secret" }), null);
  assert.deepEqual(reportTargetOf({ POWERLOOM_URL: "http://powerloom:8080", POWERLOOM_SERVICE_TOKEN: "secret" }), { url: "http://powerloom:8080", token: "secret" });
});

it("posts nothing while there is nothing to report", async () => {
  let posts = 0;
  const fetchStub = (async () => {
    posts += 1;

    return new Response(null, { status: 204 });
  }) as typeof fetch;
  const output = quietLog();
  const sampler = new PerformanceSampler({ service: "browser", target: { url: "http://powerloom:8080", token: "" }, read: async () => ({ memoryBytes: null, cpuMs: null, inProgress: null }), fetch: fetchStub, now: () => NOW, log: output.log });

  await sampler.flush();

  assert.equal(posts, 0);
  assert.deepEqual(output.warnings, []);
});

it("gives up the last minutes at a stop when PowerLoom doesn't answer", async () => {
  const hanging = (() => new Promise<Response>(() => {})) as typeof fetch;
  const sampler = new PerformanceSampler({ service: "sandbox", target: { url: "http://powerloom:8080", token: "" }, read: async () => READING, fetch: hanging, now: () => NOW, log: quietLog().log });
  const keepAlive = setInterval(() => {}, 1000);
  const started = performance.now();

  try {
    await sampler.stop();
  } finally {
    clearInterval(keepAlive);
  }

  assert.ok(performance.now() - started < FINAL_FLUSH_LIMIT_MS + 1000);
});
