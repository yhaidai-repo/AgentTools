import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { BrowserClient } from "./BrowserClient";

type Seen = { url?: string; init?: RequestInit };

function clientAnswering(status: number, body: string, seen: Seen = {}): BrowserClient {
  const fetcher = async (url: string | URL | Request, init?: RequestInit) => {
    seen.url = String(url);
    seen.init = init;

    return new Response(body || null, { status });
  };

  return new BrowserClient("http://browser:3400", "secret", fetcher as typeof fetch);
}

describe("BrowserClient", () => {
  it("opens a case with its origins and redaction values, as JSON with the token", async () => {
    const seen: Seen = {};
    const client = clientAnswering(201, JSON.stringify({ owner: "powerloom-run-7", case: "login", runId: 7, startedAt: "", expiresAt: "", mcpSessionKnown: false }), seen);
    const request = { owner: "powerloom-run-7", case: "login", runId: 7, allowedOrigins: ["http://localhost:5000"], redact: ["pa55word"] };

    const opened = await client.openCase(request);

    assert.equal(opened.ok && opened.value.case, "login");
    assert.equal(seen.url, "http://browser:3400/cases");
    assert.equal(seen.init?.method, "POST");
    assert.equal((seen.init?.headers as Record<string, string>).Authorization, "Bearer secret");
    assert.equal(seen.init?.body, JSON.stringify(request));
  });

  it("addresses a case by its owner, for the MCP proxy, typing and closing", async () => {
    const seen: Seen = {};
    const client = clientAnswering(200, JSON.stringify({ case: "login", artifacts: ["/recordings/powerloom-run-7/login/video.webm"] }), seen);

    assert.deepEqual(client.mcpEndpoint("powerloom-run-7"), { url: "http://browser:3400/cases/powerloom-run-7/mcp", headers: { Authorization: "Bearer secret" } });

    const closed = await client.closeCase("powerloom-run-7");

    assert.equal(seen.url, "http://browser:3400/cases/powerloom-run-7");
    assert.equal(seen.init?.method, "DELETE");
    assert.deepEqual(closed.ok && closed.value.artifacts, ["/recordings/powerloom-run-7/login/video.webm"]);

    await client.closeCase("powerloom-run-7", false);

    assert.equal(seen.url, "http://browser:3400/cases/powerloom-run-7?screenshots=drop");

    await client.typeText("powerloom-run-7", { element: "Password", target: "e12", text: "x", submit: false });

    assert.equal(seen.url, "http://browser:3400/cases/powerloom-run-7/type");
  });

  it("asks for a screenshot by names only", async () => {
    const seen: Seen = {};

    await clientAnswering(200, JSON.stringify({ base64: "AA==" }), seen).browserImage("powerloom-run-7", "guide", "step 1.png");

    assert.equal(seen.url, "http://browser:3400/image?owner=powerloom-run-7&caseName=guide&file=step%201.png");
  });

  it("marks a refused token as denied and passes a problem's detail on", async () => {
    const denied = await clientAnswering(401, "").listCases();
    const busy = await clientAnswering(503, JSON.stringify({ title: "Busy", detail: "4 browser cases are open" })).openCase({ owner: "o", case: "c", runId: null, allowedOrigins: [], redact: [] });

    assert.equal(denied.ok ? null : denied.denied, true);
    assert.deepEqual(busy, { ok: false, message: "4 browser cases are open", denied: false });
  });

  it("says where the service runs when it doesn't answer", async () => {
    const failing = (async () => {
      throw new Error("ECONNREFUSED");
    }) as typeof fetch;
    const client = new BrowserClient("http://browser:3400", "t", failing);

    const answer = await client.caseStatus("o");

    assert.match(answer.ok ? "" : answer.message, /browser service at http:\/\/browser:3400 doesn't answer \(ECONNREFUSED\)/);
  });
});
