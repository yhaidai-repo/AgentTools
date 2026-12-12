import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { poolSettings } from "./poolSettings";

describe("poolSettings", () => {
  it("uses the defaults when nothing is set", () => {
    const settings = poolSettings("postgres://x", {}, {});

    assert.equal(settings.max, 10);
    assert.equal(settings.connectionTimeoutMillis, 10_000);
    assert.equal(settings.statement_timeout, 60_000);
  });

  it("reads the pool size from PG_POOL_MAX and ignores a bad value", () => {
    assert.equal(poolSettings("postgres://x", {}, { PG_POOL_MAX: "25" }).max, 25);
    assert.equal(poolSettings("postgres://x", {}, { PG_POOL_MAX: "abc" }).max, 10);
    assert.equal(poolSettings("postgres://x", {}, { PG_POOL_MAX: "0" }).max, 10);
  });

  it("turns the statement limit off with 0", () => {
    assert.equal(poolSettings("postgres://x", { statementTimeoutMs: 0 }, {}).statement_timeout, 0);
  });
});
