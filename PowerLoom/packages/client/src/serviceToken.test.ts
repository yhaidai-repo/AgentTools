import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createPowerLoomClient } from "./createPowerLoomClient";
import { serviceTokenHeaders, withServiceToken } from "./serviceToken";

type Seen = { authorization?: string | null; personToken?: string | null };

function recordingFetch(seen: Seen): typeof fetch {
  return (async (input: Request | string | URL, init?: RequestInit) => {
    const headers = input instanceof Request ? input.headers : new Headers(init?.headers);

    seen.authorization = headers.get("authorization");
    seen.personToken = headers.get("x-powerloom-person-token");

    return new Response("{}", { status: 200, headers: { "content-type": "application/json" } });
  }) as typeof fetch;
}

describe("the service token", () => {
  it("is sent as a bearer header by the generated client on a write", async () => {
    const seen: Seen = {};
    const client = createPowerLoomClient("http://api", recordingFetch(seen), "secret-token");

    await client.POST("/api/records", { body: { kind: "www", sourceId: "1" } as never });

    assert.equal(seen.authorization, "Bearer secret-token");
  });

  it("is sent by a plain fetch call too", async () => {
    const seen: Seen = {};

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
    const seen: Seen = {};

    await withServiceToken(recordingFetch(seen), "")("http://api/x", { method: "POST" });
    assert.equal(seen.authorization, null);

    await withServiceToken(recordingFetch(seen), "secret-token")("http://api/x", { method: "POST", headers: { authorization: "Bearer other" } });
    assert.equal(seen.authorization, "Bearer other");
  });

  describe("the person token", () => {
    function withPersonToken(token: string | undefined, run: () => Promise<void>): Promise<void> {
      if (token) {
        process.env.POWERLOOM_PERSON_TOKEN = token;
      } else {
        delete process.env.POWERLOOM_PERSON_TOKEN;
      }

      return run().finally(() => {
        delete process.env.POWERLOOM_PERSON_TOKEN;
      });
    }

    it("is sent with a call that acts as human", () =>
      withPersonToken("person-secret", async () => {
        const seen: Seen = {};
        const client = createPowerLoomClient("http://api", recordingFetch(seen), "secret-token");

        await client.POST("/api/mail/replies", { params: { header: { "X-PowerLoom-Actor": "human" } }, body: { taskId: "T", text: "x" } as never });

        assert.equal(seen.personToken, "person-secret");
      }));

    it("is not sent with a call of another actor", () =>
      withPersonToken("person-secret", async () => {
        const seen: Seen = {};

        await withServiceToken(recordingFetch(seen), "secret-token")("http://api/x", { method: "POST", headers: { "x-powerloom-actor": "agent:coder" } });

        assert.equal(seen.personToken, null);
      }));

    it("is not sent when the caller has none, as in the agent-runner and the MCP server", () =>
      withPersonToken(undefined, async () => {
        const seen: Seen = {};

        await withServiceToken(recordingFetch(seen), "secret-token")("http://api/x", { method: "POST", headers: { "x-powerloom-actor": "human" } });

        assert.equal(seen.personToken, null);
      }));
  });
});

describe("the request timeout", () => {
  const DEFAULT_MS = 40;
  const ANSWER_MS = 120;

  function slowFetch(): typeof fetch {
    return ((_input: Request | string | URL, init?: RequestInit) => {
      const signal = init?.signal ?? (_input instanceof Request ? _input.signal : undefined);

      return new Promise<Response>((resolve, reject) => {
        const timer = setTimeout(() => resolve(new Response("{}", { headers: { "content-type": "application/json" } })), ANSWER_MS);

        signal?.addEventListener("abort", () => {
          clearTimeout(timer);
          reject(signal.reason);
        });
      });
    }) as typeof fetch;
  }

  describe("of the generated client", () => {
    const client = () => createPowerLoomClient("http://api", slowFetch(), "t", DEFAULT_MS);

    it("stops a call with no signal at the default", async () => {
      await assert.rejects(client().GET("/api/update" as never, {} as never));
    });

    it("lets a call with a longer signal finish after the default", async () => {
      const answer = await client().GET("/api/update" as never, { signal: AbortSignal.timeout(2000) } as never);

      assert.equal(answer.response.ok, true);
    });
  });

  describe("of a plain fetch", () => {
    const plain = () => withServiceToken(slowFetch(), "t", DEFAULT_MS);

    it("stops a call with no signal at the default", async () => {
      await assert.rejects(plain()("http://api/x"));
    });

    it("lets a call with a longer signal finish after the default", async () => {
      const answer = await plain()("http://api/x", { signal: AbortSignal.timeout(2000) });

      assert.equal(answer.ok, true);
    });
  });
});
