import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { PgDialect } from "drizzle-orm/pg-core";
import { FIRST_LINE, firstLine } from "./readStepResults";

describe("firstLine", () => {
  it("passes the first-line pattern as a bound parameter, so its backslashes reach the database", () => {
    const query = new PgDialect().sqlToQuery(firstLine);

    assert.ok(query.params.includes(FIRST_LINE));
    assert.ok(!query.sql.includes("[^"));
  });

  it("matches the first line that holds something", () => {
    assert.equal("\n  Summary text\nmore".match(FIRST_LINE)?.[0], "Summary text");
  });
});
