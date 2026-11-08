import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { claimRequestText } from "./claimRequest";
import type { RecordedQuery } from "./models/RecordedQuery";
import { kit, NOW, toolNamed } from "./sqlLocalTestKit";

const MINUTE_MS = 60_000;
const other = "powerloom-run-9";

function claimRow(owner: string, minutesLeft: number, note?: string) {
  return { tool: "sql_local_claim", request: claimRequestText({ name: "dev", minutes: 30, until: new Date(NOW.getTime() + minutesLeft * MINUTE_MS), owner, note }) };
}

function newestRow(row: { tool: string; request: string } | null) {
  return (query: RecordedQuery) => (query.groupBy.length === 0 && row ? [row] : []);
}

describe("sql_local_claim", () => {
  it("claims a free server for 30 minutes by default and logs the claim in the form the parser reads", async () => {
    const { tools, entries } = kit();

    const result = await toolNamed(tools, "sql_local_claim").handler({ name: "dev", note: "rebuilding the orders data" });

    assert.equal(result.isError, undefined);
    assert.match(result.text, /^Claimed dev for 30 min, until 2026-11-08T12:30:00Z/);
    assert.equal(entries[0].tool, "sql_local_claim");
    assert.equal(entries[0].resource, "dev");
    assert.equal(entries[0].outcome, "ok");
    assert.equal(entries[0].request, "claim dev for 30 min until 2026-11-08T12:30:00Z by powerloom-run-7: rebuilding the orders data");
  });

  it("looks only at the newest successful claim or release of the server in the last 121 minutes", async () => {
    const { tools, queries } = kit();

    await toolNamed(tools, "sql_local_claim").handler({ name: "dev", minutes: 10 });

    const { where, orderBy, limit } = queries[0];

    assert.match(where.sql, /"data_access"\."outcome" = \$3/);
    assert.match(where.sql, /"data_access"\."tool" in \(\$4, \$5\)/);
    assert.deepEqual(where.params.slice(0, 5), ["work", "dev", "ok", "sql_local_claim", "sql_local_release"]);
    assert.equal(new Date(where.params[5] as string).toISOString(), "2026-11-08T09:59:00.000Z");
    assert.match(orderBy[0], /desc/);
    assert.equal(limit, 1);
  });

  it("refuses a server another owner holds, with who, the minutes left and the note", async () => {
    const { tools, entries } = kit({ logRows: newestRow(claimRow(other, 12, "rebuilding orders")) });

    const result = await toolNamed(tools, "sql_local_claim").handler({ name: "dev" });

    assert.equal(result.isError, true);
    assert.match(result.text, /dev is claimed by powerloom-run-9 for another 12 min \(until 2026-11-08T12:12:00Z\): rebuilding orders/);
    assert.equal(entries[0].outcome, "refused");
  });

  it("lets the holder renew its claim", async () => {
    const { tools, entries } = kit({ logRows: newestRow(claimRow("powerloom-run-7", 5)) });

    const result = await toolNamed(tools, "sql_local_claim").handler({ name: "dev", minutes: 60 });

    assert.equal(result.isError, undefined);
    assert.match(result.text, /^Renewed your claim on dev for 60 min, until 2026-11-08T13:00:00Z/);
    assert.equal(entries[0].outcome, "ok");
  });

  it("lets anyone claim once the claim has run out", async () => {
    const { tools } = kit({ logRows: newestRow(claimRow(other, -1)) });

    const result = await toolNamed(tools, "sql_local_claim").handler({ name: "dev" });

    assert.equal(result.isError, undefined);
    assert.match(result.text, /^Claimed dev/);
  });

  it("lets anyone claim after a release", async () => {
    const { tools } = kit({ logRows: newestRow({ tool: "sql_local_release", request: "release dev by powerloom-run-9" }) });

    const result = await toolNamed(tools, "sql_local_claim").handler({ name: "dev" });

    assert.match(result.text, /^Claimed dev/);
  });

  it("tells two chats of one agent apart by their owner", async () => {
    const row = { tool: "sql_local_claim", request: claimRequestText({ name: "dev", minutes: 30, until: new Date(NOW.getTime() + 20 * MINUTE_MS), owner: "powerloom-chat-aaa" }) };
    const second = kit({ caller: { runId: null, owner: "powerloom-chat-bbb" }, logRows: newestRow(row) });
    const holder = kit({ caller: { runId: null, owner: "powerloom-chat-aaa" }, logRows: newestRow(row) });

    const refused = await toolNamed(second.tools, "sql_local_claim").handler({ name: "dev" });
    const renewed = await toolNamed(holder.tools, "sql_local_claim").handler({ name: "dev" });

    assert.equal(holder.env.context.agentId, second.env.context.agentId);
    assert.match(refused.text, /claimed by powerloom-chat-aaa/);
    assert.match(renewed.text, /^Renewed/);
  });

  it("rejects minutes outside 1 to 120", () => {
    const { tools } = kit();
    const minutes = (toolNamed(tools, "sql_local_claim").input as Record<string, { safeParse: (value: unknown) => { success: boolean } }>).minutes;

    assert.equal(minutes.safeParse(1).success, true);
    assert.equal(minutes.safeParse(120).success, true);
    assert.equal(minutes.safeParse(0).success, false);
    assert.equal(minutes.safeParse(121).success, false);
  });
});

describe("sql_local_release", () => {
  it("releases the holder's own claim and logs it", async () => {
    const { tools, entries } = kit({ logRows: newestRow(claimRow("powerloom-run-7", 20)) });

    const result = await toolNamed(tools, "sql_local_release").handler({ name: "dev" });

    assert.equal(result.text, "Released your claim on dev.");
    assert.equal(entries[0].tool, "sql_local_release");
    assert.equal(entries[0].request, "release dev by powerloom-run-7");
    assert.equal(entries[0].outcome, "ok");
  });

  it("refuses to release another owner's claim", async () => {
    const { tools, entries } = kit({ logRows: newestRow(claimRow(other, 20, "rebuilding orders")) });

    const result = await toolNamed(tools, "sql_local_release").handler({ name: "dev" });

    assert.equal(result.isError, true);
    assert.match(result.text, /claimed by powerloom-run-9 for another 20 min/);
    assert.match(result.text, /Only powerloom-run-9 can release it/);
    assert.equal(entries[0].outcome, "refused");
  });

  it("has nothing to release when there is no claim, when it ran out, or after a release", async () => {
    const none = kit();
    const expired = kit({ logRows: newestRow(claimRow(other, -5)) });
    const released = kit({ logRows: newestRow({ tool: "sql_local_release", request: "release dev by powerloom-run-9" }) });

    for (const { tools } of [none, expired, released]) {
      const result = await toolNamed(tools, "sql_local_release").handler({ name: "dev" });

      assert.equal(result.text, "dev has no claim to release.");
    }
  });
});
