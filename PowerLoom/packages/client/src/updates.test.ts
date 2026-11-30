import assert from "node:assert/strict";
import { createServer, type IncomingMessage } from "node:http";
import { describe, it } from "node:test";
import type { UpdateRequestAnswer } from "@powerloom/core";
import { createPowerLoomClient } from "./createPowerLoomClient";
import { requestUpdate } from "./updates";

const STATUS = { available: true, phase: "requested", newChoices: [], releaseNotes: [], replacedEdits: [] };

// A PowerLoom that records what arrives and answers as told.
async function powerloomAnswering(status: number, body: unknown, run: (client: ReturnType<typeof createPowerLoomClient>) => Promise<UpdateRequestAnswer>) {
  const received: { method: string; url: string; body: unknown }[] = [];
  const server = createServer(async (request, response) => {
    received.push(await callOf(request));
    response.writeHead(status, { "content-type": status < 400 ? "application/json" : "application/problem+json" }).end(JSON.stringify(body));
  });

  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));

  try {
    const { port } = server.address() as { port: number };
    const answer = await run(createPowerLoomClient(`http://127.0.0.1:${port}`));

    return { received, answer };
  } finally {
    server.close();
  }
}

async function callOf(request: IncomingMessage) {
  const text = Buffer.concat(await request.toArray()).toString("utf8");

  return { method: request.method ?? "", url: request.url ?? "", body: text ? JSON.parse(text) : null };
}

describe("Update in the popup", () => {
  it("sends the names of the new choices ticked", async () => {
    const { received, answer } = await powerloomAnswering(200, STATUS, (client) => requestUpdate(client, ["searxng", "devhub"]));

    assert.deepEqual(received, [{ method: "POST", url: "/api/update/request", body: { install: ["searxng", "devhub"] } }]);
    assert.equal(answer.ok, true);
    assert.equal(answer.status?.phase, "requested");
  });

  it("sends an empty list when nothing is ticked, so the request has the body the API reads", async () => {
    const { received } = await powerloomAnswering(200, STATUS, (client) => requestUpdate(client, []));

    assert.deepEqual(received[0].body, { install: [] });
  });

  it("sends an empty list when called as it was before choices", async () => {
    const { received } = await powerloomAnswering(200, STATUS, (client) => requestUpdate(client));

    assert.deepEqual(received[0].body, { install: [] });
  });

  it("says why PowerLoom refused a name it did not offer", async () => {
    const { answer } = await powerloomAnswering(400, { detail: "sandbox isn't a new choice of this release." }, (client) => requestUpdate(client, ["sandbox"]));

    assert.equal(answer.ok, false);
    assert.equal(answer.message, "sandbox isn't a new choice of this release.");
  });
});
