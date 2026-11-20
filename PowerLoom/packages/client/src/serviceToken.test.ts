import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createPowerLoomClient } from "./createPowerLoomClient";
import { serviceTokenHeaders, withServiceToken } from "./serviceToken";

function recordingFetch(seen: { authorization?: string | null }): typeof fetch {
  return (async (input: Request | string | URL, init?: RequestInit) => {
    seen.authorization = input instanceof Request ? input.headers.get("authorization") : new Headers(init?.headers).get("authorization");

    return new Response("{}", { status: 200, headers: { "content-type": "application/json" } });
  }) as typeof fetch;
}

describe("the service token", () => {
  it("is sent as a bearer header by the generated client on a write", async () => {
    const seen: { authorization?: string | null } = {};
    const client = createPowerLoomClient("http://api", recordingFetch(seen), "secret-token");

    await client.POST("/api/records", { body: { kind: "www", sourceId: "1" } as never });

    assert.equal(seen.authorization, "Bearer secret-token");
  });

  it("is sent by a plain fetch call too", async () => {
    const seen: { authorization?: string | null } = {};

    await withServiceToken(recordingFetch(seen), "secret-token")("http://api/api/bugs", { method: "POST", body: "{}" });

    assert.equal(seen.authorization, "Bearer secret-token");
  });

  it("is read from POWERLOOM_SERVICE_TOKEN when none is given", () => {
    process.env.POWERLOOM_SERVICE_TOKEN = "from-env";

    try {
      assert.deepEqual(serviceTokenHeaders(), { authorization: "Bearer from-env" });
    } finally {
      delete process.env.POWERLOOM_SERVICE_TOKEN;
    }
  });

  it("sends no header when there is no token, and keeps an Authorization the call set", async () => {
    const seen: { authorization?: string | null } = {};

    await withServiceToken(recordingFetch(seen), "")("http://api/x", { method: "POST" });
    assert.equal(seen.authorization, null);

    await withServiceToken(recordingFetch(seen), "secret-token")("http://api/x", { method: "POST", headers: { authorization: "Bearer other" } });
    assert.equal(seen.authorization, "Bearer other");
  });
});
