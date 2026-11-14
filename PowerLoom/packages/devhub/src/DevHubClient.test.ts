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
    assert.match(!answer.ok ? answer.message : "", /Start-DevHub\.ps1/);
  });

  it("escapes the owner in the stop call", async () => {
    const seen: { url?: string; init?: RequestInit } = {};

    await clientAnswering(200, JSON.stringify({ output: [] }), seen).stop("run 7");

    assert.equal(seen.url, "http://devhub:1/stack?owner=run%207");
    assert.equal(seen.init?.method, "DELETE");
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
