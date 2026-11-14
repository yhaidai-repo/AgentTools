import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { PowerLoomDb } from "@powerloom/db";
import { MAX_COPIED_FILE_BYTES } from "@powerloom/sandbox";
import { PgDialect } from "drizzle-orm/pg-core";
import type { SQL } from "drizzle-orm";
import { createAttachmentSource } from "./attachmentSource";

// A database that answers the two selects of the source in turn, and keeps the conditions they were given as SQL text with their parameters.
function dbOf(answers: unknown[][], conditions: { sql: string; params: unknown[] }[] = []): PowerLoomDb {
  const dialect = new PgDialect();
  const rows = [...answers];

  return {
    select: () => ({
      from: () => ({
        where: (condition: SQL) => {
          conditions.push(dialect.sqlToQuery(condition));

          return Promise.resolve(rows.shift() ?? []);
        },
      }),
    }),
  } as unknown as PowerLoomDb;
}

describe("createAttachmentSource", () => {
  it("reads only the attachments of the run's PBI and of its own task: the condition names both, and the id", async () => {
    const conditions: { sql: string; params: unknown[] }[] = [];
    const bytes = Buffer.from([1, 2, 0, 255]);
    const source = createAttachmentSource(dbOf([[{ fileName: "a.zip", sizeBytes: 4 }], [{ bytes }]], conditions), { pbiId: 38519, itemId: "AT-1-001" });
    const fetched = await source.fetch("att-12");

    assert.deepEqual(fetched, { ok: true, file: { id: 12, fileName: "a.zip", bytes } });
    assert.match(conditions[0].sql, /"attachment"\."id" = \$1/);
    assert.match(conditions[0].sql, /"attachment"\."pbi_id" = \$2 or "attachment"\."item_id" = \$3/);
    assert.deepEqual(conditions[0].params, [12, 38519, "AT-1-001"]);
  });

  it("for a task with no PBI reads its own files only (user decision 2026-11-06), and for a run with neither reads none", async () => {
    const conditions: { sql: string; params: unknown[] }[] = [];

    await createAttachmentSource(dbOf([[]], conditions), { pbiId: null, itemId: "AT-2-001" }).fetch("ATT-3");

    assert.doesNotMatch(conditions[0].sql, /pbi_id/);
    assert.deepEqual(conditions[0].params, [3, "AT-2-001"]);

    const nothing = await createAttachmentSource(dbOf([]), { pbiId: null, itemId: null }).fetch("ATT-3");

    assert.equal(nothing.ok, false);
  });

  it("says there is none for an id that is not an attachment's, one of someone else's, and one that is not an id at all", async () => {
    const source = createAttachmentSource(dbOf([[], []]), { pbiId: 1, itemId: "AT-1-001" });

    for (const ref of ["ATT-404", "ATT-x", "PBI-7", ""]) {
      const fetched = await source.fetch(ref);

      assert.equal(fetched.ok, false, ref);
      assert.match(fetched.ok ? "" : fetched.message, /No attachment/);
    }
  });

  it("refuses a file over the cap before it reads its bytes", async () => {
    const conditions: { sql: string; params: unknown[] }[] = [];
    const source = createAttachmentSource(dbOf([[{ fileName: "big.iso", sizeBytes: MAX_COPIED_FILE_BYTES + 1 }], [{ bytes: Buffer.alloc(1) }]], conditions), { pbiId: 1, itemId: null });
    const fetched = await source.fetch("ATT-9");

    assert.equal(fetched.ok, false);
    assert.match(fetched.ok ? "" : fetched.message, /big\.iso\) is \d+ bytes, over the 20 MB/);
    assert.equal(conditions.length, 1, "the content was not asked for");
  });
});
