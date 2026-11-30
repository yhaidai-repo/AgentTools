import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { DevHubClient } from "./DevHubClient";

function clientAnswering(status: number, body: string, seen: { url?: string; init?: RequestInit } = {}) {
  const fetcher = async (url: string | URL | Request, init?: RequestInit) => {
    seen.url = String(url);
    seen.init = init;

    return new Response(body || null, { status });
  };

  return new DevHubClient("http://devhub:1", "secret", fetcher as typeof fetch);
}

describe("DevHubClient", () => {
  it("sends the token and the start request as JSON", async () => {
    const seen: { url?: string; init?: RequestInit } = {};
    const client = clientAnswering(202, "", seen);

    const answer = await client.start({ services: ["catalog"], owner: "powerloom-run-7" });

    assert.deepEqual(answer, { ok: true, value: null });
    assert.equal(seen.url, "http://devhub:1/stack");
    assert.equal((seen.init?.headers as Record<string, string>).Authorization, "Bearer secret");
    assert.equal(seen.init?.body, JSON.stringify({ services: ["catalog"], owner: "powerloom-run-7" }));
  });

  it("sends a bundle to the import endpoint as raw bytes with the repo, base and commit in the query", async () => {
    const seen: { url?: string; init?: RequestInit } = {};
    const body = JSON.stringify({ repo: "app", sha: "b".repeat(40), path: "D:/stack/sources/app/wt" });
    const bundle = new Uint8Array([1, 2, 3]);

    const answer = await clientAnswering(200, body, seen).importSource({ repo: "app", base: "a".repeat(40), sha: "b".repeat(40) }, bundle);

    assert.deepEqual(answer, { ok: true, value: { repo: "app", sha: "b".repeat(40), path: "D:/stack/sources/app/wt" } });
    assert.equal(seen.url, `http://devhub:1/repos/import?repo=app&base=${"a".repeat(40)}&sha=${"b".repeat(40)}`);
    assert.equal(seen.init?.method, "POST");
    assert.equal(seen.init?.body, bundle);
    assert.equal((seen.init?.headers as Record<string, string>)["Content-Type"], "application/octet-stream");
    assert.equal((seen.init?.headers as Record<string, string>).Authorization, "Bearer secret");
  });

  it("answers an import DevHub refused with its problem text", async () => {
    const problem = JSON.stringify({ title: "Bad Request", detail: "The bundle does not verify." });

    const answer = await clientAnswering(400, problem).importSource({ repo: "app", base: "a".repeat(40), sha: "b".repeat(40) }, new Uint8Array());

    assert.deepEqual(answer, { ok: false, message: "The bundle does not verify.", denied: false });
  });

  it("sends the sources of a start", async () => {
    const seen: { url?: string; init?: RequestInit } = {};

    await clientAnswering(202, "", seen).start({ services: ["web"], owner: "o", sources: [{ repo: "app", sha: "b".repeat(40) }] });

    assert.equal(seen.init?.body, JSON.stringify({ services: ["web"], owner: "o", sources: [{ repo: "app", sha: "b".repeat(40) }] }));
  });

  it("sends the checkouts of a start", async () => {
    const seen: { url?: string; init?: RequestInit } = {};
    const request = { services: ["web"], branch: "feature/x", owner: "o", checkouts: { app: "D:/app-wt/feature/x" } };

    await clientAnswering(202, "", seen).start(request);

    assert.equal(seen.init?.body, JSON.stringify(request));
  });

  it("lists the profiles DevHub reports once each, from its values files, and nothing else", async () => {
    const seen: { url?: string; init?: RequestInit } = {};
    const body = JSON.stringify([{ file: "dev", extends: null, secrets: [{ file: "dev", name: "a", state: "set", length: 3, usedBy: [] }, { file: "dev", name: "b", state: "set", length: 3, usedBy: [] }] }, { file: "local-db", extends: "dev", secrets: [] }]);

    const answer = await clientAnswering(200, body, seen).profiles();

    assert.deepEqual(answer, { ok: true, value: ["dev", "local-db"] });
    assert.equal(seen.url, "http://devhub:1/config/secrets");
    assert.equal(seen.init?.method, "GET");
  });

  it("passes a refused or failed profile list on as it is", async () => {
    const denied = await clientAnswering(401, "").profiles();

    assert.equal(denied.ok, false);
    assert.equal(!denied.ok && denied.denied, true);
  });

  it("marks a refused token as denied", async () => {
    const answer = await clientAnswering(401, "").status();

    assert.equal(answer.ok, false);
    assert.equal(!answer.ok && answer.denied, true);
  });

  it("gives the problem's detail for a refused request", async () => {
    const answer = await clientAnswering(409, JSON.stringify({ title: "Conflict", detail: "A local stack is running." })).start({ services: ["catalog"], owner: "x" });

    assert.deepEqual(answer, { ok: false, message: "A local stack is running.", denied: false });
  });

  it("says how to start DevHub when it doesn't answer", async () => {
    const failing = (async () => {
      throw new Error("ECONNREFUSED");
    }) as unknown as typeof fetch;

    const answer = await new DevHubClient("http://devhub:1", "secret", failing).services();

    assert.equal(answer.ok, false);
    assert.match(!answer.ok ? answer.message : "", /DevHub\/Start-DevHub\.ps1.*only where the installer was run with devhub in -Apps.*scheduled task "PowerLoom DevHub".*stack\/service\/devhub\.log/);
    assert.doesNotMatch(!answer.ok ? answer.message : "", /\bD:\/Projects/);
  });

  it("escapes the owner in the stop call", async () => {
    const seen: { url?: string; init?: RequestInit } = {};

    await clientAnswering(200, JSON.stringify({ output: [] }), seen).stop("run 7");

    assert.equal(seen.url, "http://devhub:1/stack?owner=run%207");
    assert.equal(seen.init?.method, "DELETE");
  });

  it("asks about the project it was made for on every stack call", async () => {
    const seen: { url?: string; init?: RequestInit } = {};
    const client = clientAnswering(200, "{}", seen).forProject("other app");
    const calls = [
      () => client.services(),
      () => client.status(),
      () => client.logs("web", 5, true),
      () => client.stop("o"),
      () => client.importSource({ repo: "app", base: "a", sha: "b" }, new Uint8Array()),
    ];
    const urls: string[] = [];

    for (const call of calls) {
      await call();
      urls.push(seen.url!);
    }

    assert.deepEqual(urls, [
      "http://devhub:1/services?project=other%20app",
      "http://devhub:1/stack?project=other%20app",
      "http://devhub:1/stack/logs/web?lines=5&error=true&project=other%20app",
      "http://devhub:1/stack?owner=o&project=other%20app",
      "http://devhub:1/repos/import?repo=app&base=a&sha=b&project=other%20app",
    ]);

    await client.start({ services: ["web"], owner: "o" });

    assert.equal(seen.init?.body, JSON.stringify({ services: ["web"], owner: "o", project: "other app" }));
  });

  it("calls the service operations as the owner, on the default project or the named one", async () => {
    const seen: { url?: string; init?: RequestInit } = {};
    const client = clientAnswering(202, "", seen);

    await client.startService("web api", "run 7");

    assert.equal(seen.url, "http://devhub:1/stack/services/web%20api/start?owner=run%207");
    assert.equal(seen.init?.method, "POST");

    await client.restartService("web", "o");

    assert.equal(seen.url, "http://devhub:1/stack/services/web/restart?owner=o");

    await client.forProject("other").stopService("web", "o");

    assert.equal(seen.url, "http://devhub:1/stack/services/web/stop?owner=o&project=other");

    await client.forProject("other").switchDependency("web", { dependency: "api", target: "dev", owner: "o" });

    assert.equal(seen.url, "http://devhub:1/stack/services/web/switch");
    assert.equal(seen.init?.body, JSON.stringify({ dependency: "api", target: "dev", owner: "o", project: "other" }));
  });

  it("lists the projects DevHub has a stack for", async () => {
    const seen: { url?: string; init?: RequestInit } = {};
    const body = JSON.stringify([{ project: "shop", phase: "ready", owner: "o" }]);

    const answer = await clientAnswering(200, body, seen).stacks();

    assert.equal(seen.url, "http://devhub:1/stacks");
    assert.deepEqual(answer, { ok: true, value: [{ project: "shop", phase: "ready", owner: "o" }] });
  });

  it("asks for secret names, one value by name and the redaction values", async () => {
    const seen: { url?: string; init?: RequestInit } = {};
    const client = clientAnswering(200, JSON.stringify({ value: "pa55word" }), seen);

    const value = await client.secretValue("app dev-password");

    assert.equal(value.ok && value.value.value, "pa55word");
    assert.equal(seen.url, "http://devhub:1/secrets/value?name=app%20dev-password");

    await client.secretNames();

    assert.equal(seen.url, "http://devhub:1/secrets/names");

    await client.redactionValues();

    assert.equal(seen.url, "http://devhub:1/secrets/redaction");
  });
});
