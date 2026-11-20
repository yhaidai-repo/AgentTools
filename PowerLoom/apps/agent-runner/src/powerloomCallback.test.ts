import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import { PowerLoomCallback } from "./powerloomCallback";

describe("PowerLoomCallback.completed", () => {
  let seen: { url: string; authorization: string | null } | null = null;

  beforeEach(() => {
    seen = null;
    process.env.POWERLOOM_SERVICE_TOKEN = "env-token";
    globalThis.fetch = (async (input: Request | string | URL, init?: RequestInit) => {
      seen = { url: String(input), authorization: new Headers(init?.headers).get("authorization") };

      return new Response("{}", { status: 200 });
    }) as typeof fetch;
  });

  afterEach(() => {
    delete process.env.POWERLOOM_SERVICE_TOKEN;
  });

  it("sends the service token with the run's completion", async () => {
    await new PowerLoomCallback("http://powerloom:8080").completed("AT-1-001", { runId: 3, outcome: "completed" as never, error: null });

    assert.equal(seen?.url, "http://powerloom:8080/api/agent-runs/AT-1-001/completed");
    assert.equal(seen?.authorization, "Bearer env-token");
  });
});
