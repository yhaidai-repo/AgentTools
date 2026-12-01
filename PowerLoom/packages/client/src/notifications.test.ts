import assert from "node:assert/strict";
import { createServer } from "node:http";
import { describe, it } from "node:test";
import { createPowerLoomClient } from "./createPowerLoomClient";
import { dismissNotification, loadNotifications } from "./notifications";

const NOTICES = { items: [{ id: 4, sender: "admin@author.example", subject: "Hello", receivedAt: "2026-12-01T08:00:00Z", inboxKind: "gmail", internetMessageId: "a@b.example" }], total: 1 };

// A PowerLoom that records what arrives and answers as told.
async function powerloomAnswering<T>(status: number, body: unknown, run: (client: ReturnType<typeof createPowerLoomClient>) => Promise<T>) {
  const received: { method: string; url: string }[] = [];
  const server = createServer((request, response) => {
    received.push({ method: request.method ?? "", url: request.url ?? "" });
    response.writeHead(status, { "content-type": "application/json" }).end(body === undefined ? undefined : JSON.stringify(body));
  });

  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));

  try {
    const { port } = server.address() as { port: number };

    return { received, answer: await run(createPowerLoomClient(`http://127.0.0.1:${port}`)) };
  } finally {
    server.close();
  }
}

describe("the mail card's calls", () => {
  it("asks for the unseen mails of the vault", async () => {
    const { received, answer } = await powerloomAnswering(200, NOTICES, (client) => loadNotifications(client, "my vault"));

    assert.deepEqual(received, [{ method: "GET", url: "/api/notifications?vault=my%20vault" }]);
    assert.deepEqual(answer, NOTICES);
  });

  it("answers null when PowerLoom can't be reached", async () => {
    assert.equal(await loadNotifications(createPowerLoomClient("http://127.0.0.1:1"), "v"), null);
  });

  it("dismisses one notification by its id", async () => {
    const { received, answer } = await powerloomAnswering(204, undefined, (client) => dismissNotification(client, 4));

    assert.deepEqual(received, [{ method: "POST", url: "/api/notifications/4/dismiss" }]);
    assert.equal(answer, true);
  });

  it("says a dismissal failed when PowerLoom has no such notification", async () => {
    const { answer } = await powerloomAnswering(404, { detail: "That notification doesn't exist." }, (client) => dismissNotification(client, 9));

    assert.equal(answer, false);
  });
});
