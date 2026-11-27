import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import { callPowerLoom } from "./powerloomPost";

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
});
