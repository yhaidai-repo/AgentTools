import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import { callPowerLoom } from "./powerloomPost";
import { postBug } from "./reportBug/postBug";

let authorization: string | null = null;

const recording = (async (input: Request | string | URL, init?: RequestInit) => {
  authorization = new Headers(init?.headers).get("authorization");

  return new Response(JSON.stringify({ adoId: 7 }), { status: 200, headers: { "content-type": "application/json" } });
}) as typeof fetch;

describe("the agents' raw calls to PowerLoom", () => {
  beforeEach(() => {
    authorization = null;
    process.env.POWERLOOM_SERVICE_TOKEN = "env-token";
  });

  afterEach(() => {
    delete process.env.POWERLOOM_SERVICE_TOKEN;
  });

  it("send the service token with a write", async () => {
    await callPowerLoom("http://api", "POST", "api/vaults/v/facts", {}, recording);

    assert.equal(authorization, "Bearer env-token");
  });

  it("send it with a bug too (postBug)", async () => {
    const page = await postBug("http://api", { title: "t" } as never, recording);

    assert.equal(page, "PBI-7");
    assert.equal(authorization, "Bearer env-token");
  });
});
