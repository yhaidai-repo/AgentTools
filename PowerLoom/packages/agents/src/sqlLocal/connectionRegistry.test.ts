import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import { registerConnection, unregisterConnection } from "./connectionRegistry";
import { instance, kit } from "./sqlLocalTestKit";

describe("the Local SQL registry's calls to PowerLoom's API", () => {
  let sent: { method?: string; authorization: string | null }[] = [];

  beforeEach(() => {
    sent = [];
    process.env.POWERLOOM_SERVICE_TOKEN = "env-token";
  });

  afterEach(() => {
    delete process.env.POWERLOOM_SERVICE_TOKEN;
  });

  function recordingEnv() {
    const { env } = kit();
    const fetcher = (async (_url: string, init: RequestInit) => {
      sent.push({ method: init.method, authorization: new Headers(init.headers).get("authorization") });

      return new Response("{}", { status: 200 });
    }) as unknown as typeof fetch;

    return { ...env, options: { ...env.options, fetcher } };
  }

  it("send the service token with a register and an unregister", async () => {
    const env = recordingEnv();

    await registerConnection(env, instance as never);
    await unregisterConnection(env, "dev");

    assert.deepEqual(sent.map((call) => [call.method, call.authorization]), [["POST", "Bearer env-token"], ["DELETE", "Bearer env-token"]]);
  });
});
