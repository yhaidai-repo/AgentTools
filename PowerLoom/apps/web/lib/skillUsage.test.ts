import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { PowerLoomDb } from "@powerloom/db";
import { drizzle } from "drizzle-orm/node-postgres";
import { loadSkillUsage } from "./skillUsage";

// A database that records the queries sent to it and answers each with the same rows (as arrays, drizzle's row mode).
function answering(rows: unknown[][]) {
  const queries: { text: string; values: unknown[] }[] = [];
  const client = {
    query: async (query: { text: string }, values: unknown[]) => {
      queries.push({ text: query.text, values });

      return { rows };
    },
  };

  return { db: drizzle({ client: client as never }) as unknown as PowerLoomDb, queries };
}

describe("loadSkillUsage", () => {
  it("asks once for the vault's skill loads since the start, grouped by skill", async () => {
    const { db, queries } = answering([]);

    await loadSkillUsage(db, "synthetic", new Date("2026-01-01T00:00:00Z"));

    assert.equal(queries.length, 1);
    assert.match(queries[0].text, /count\(\*\).*max\("started_at"\).*from "data_access"/);
    assert.match(queries[0].text, /where .*"vault" = \$1.*"kind" = \$2.*"started_at" >= \$3.*group by "data_access"\."resource"/);
    assert.deepEqual(queries[0].values, ["synthetic", "skills", "2026-01-01T00:00:00.000Z"]);
  });

  it("keys each skill's count and last load by its name", async () => {
    const { db } = answering([["reviews", "3", "2026-01-02 10:00:00+00"]]);

    const usage = await loadSkillUsage(db, "synthetic", new Date(0));

    assert.deepEqual(usage.get("reviews"), { loads: 3, lastLoadedAt: new Date("2026-01-02T10:00:00Z") });
    assert.equal(usage.get("unused"), undefined);
  });
});
