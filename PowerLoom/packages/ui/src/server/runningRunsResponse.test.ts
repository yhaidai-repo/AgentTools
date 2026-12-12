import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { PowerLoomDb } from "@powerloom/db";
import { runningRunsResponse } from "./runningRunsResponse";

function fakeDb(rows: { id: number }[]): PowerLoomDb {
  const query = { from: () => query, leftJoin: () => query, where: () => query, orderBy: async () => rows };

  return { select: () => query } as unknown as PowerLoomDb;
}

describe("runningRunsResponse", () => {
  it("answers the ids of the running runs, uncached", async () => {
    const response = await runningRunsResponse(fakeDb([{ id: 4 }, { id: 9 }]), "main");

    assert.deepEqual(await response.json(), { ids: [4, 9] });
    assert.equal(response.headers.get("Cache-Control"), "no-store");
  });

  it("answers no ids without a vault", async () => {
    const response = await runningRunsResponse(fakeDb([{ id: 4 }]), null);

    assert.deepEqual(await response.json(), { ids: [] });
  });
});
