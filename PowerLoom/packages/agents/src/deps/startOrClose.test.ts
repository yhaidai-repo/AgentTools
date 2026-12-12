import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { startOrClose } from "./startOrClose";

class FakeServer {
  closed = false;

  async close(): Promise<void> {
    this.closed = true;
  }
}

const later = <T>(value: T, ms: number) => new Promise<T>((resolve) => setTimeout(() => resolve(value), ms));

describe("startOrClose", () => {
  it("returns a server that starts in time and leaves it open", async () => {
    const server = new FakeServer();

    assert.equal(await startOrClose(Promise.resolve(server), 1000), server);
    assert.equal(server.closed, false);
  });

  it("returns null for a slow start and closes the server when it comes up", async () => {
    const server = new FakeServer();

    assert.equal(await startOrClose(later(server, 40), 10), null);
    await later(null, 80);

    assert.equal(server.closed, true);
  });

  it("ignores a slow start that fails later", async () => {
    const failing = new Promise<FakeServer>((_, reject) => setTimeout(() => reject(new Error("late")), 40));

    assert.equal(await startOrClose(failing, 10), null);
    await later(null, 80);
  });
});
