import assert from "node:assert/strict";
import { createServer, type IncomingMessage } from "node:http";
import { describe, it } from "node:test";
import { createPowerLoomClient } from "./createPowerLoomClient";
import { mailReplyPort } from "./mailReplyPort";

const REQUEST = { taskId: "WT-7", text: "Thanks", actor: "agent:report-desk", runId: 5 };

// A PowerLoom that records what arrives and answers as told.
async function powerloomAnswering(status: number, body: unknown, run: (port: ReturnType<typeof mailReplyPort>) => Promise<void>) {
  const received: { method: string; url: string; actor: string | undefined; body: unknown }[] = [];
  const server = createServer(async (request, response) => {
    received.push(await callOf(request));
    response.writeHead(status, { "content-type": status < 400 ? "application/json" : "application/problem+json" }).end(JSON.stringify(body));
  });

  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));

  try {
    const { port } = server.address() as { port: number };

    await run(mailReplyPort(createPowerLoomClient(`http://127.0.0.1:${port}`)));
  } finally {
    server.close();
  }

  return received;
}

async function callOf(request: IncomingMessage) {
  const bytes = Buffer.concat(await request.toArray());

  return { method: request.method ?? "", url: request.url ?? "", actor: request.headers["x-powerloom-actor"] as string | undefined, body: JSON.parse(bytes.toString("utf8")) };
}

describe("the mail reply port", () => {
  it("sends a reply, with who asks in the actor header", async () => {
    const received = await powerloomAnswering(200, { ok: true, detail: "Sent." }, async (port) => {
      assert.deepEqual(await port.sendMailReply(REQUEST), { ok: true, value: { ok: true, detail: "Sent." } });
    });

    assert.deepEqual(received, [{ method: "POST", url: "/api/mail/replies", actor: "agent:report-desk", body: { taskId: "WT-7", text: "Thanks", runId: 5 } }]);
  });

  it("proposes a reply the same way", async () => {
    const received = await powerloomAnswering(200, { itemId: "HT-3" }, async (port) => {
      assert.deepEqual(await port.proposeMailReply(REQUEST), { ok: true, value: { itemId: "HT-3" } });
    });

    assert.deepEqual([received[0].url, received[0].actor], ["/api/mail/replies/proposals", "agent:report-desk"]);
  });

  it("passes PowerLoom's refusal on", async () => {
    await powerloomAnswering(403, { detail: "Not auto." }, async (port) => {
      assert.deepEqual(await port.sendMailReply(REQUEST), { ok: false, error: "Not auto." });
    });
  });
});
