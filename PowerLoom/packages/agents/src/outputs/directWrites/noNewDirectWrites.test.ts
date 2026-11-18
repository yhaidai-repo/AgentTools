import assert from "node:assert/strict";
import { resolve } from "node:path";
import { describe, it } from "node:test";
import { DIRECT_WRITE_ALLOWLIST } from "./directWriteAllowlist";
import { scanDirectWrites } from "./scanDirectWrites";

const REPOSITORY_ROOT = resolve(import.meta.dirname, "../../../../../..");

// Single write API: every write goes through PowerLoom's API, and only telemetry may stay direct. This fails on a drizzle
// insert, update or delete outside the allowlist, and on an allowlist entry that no longer matches the code, so the list can
// only shrink.
describe("direct drizzle writes", () => {
  const found = scanDirectWrites(REPOSITORY_ROOT);

  it("only happen in the files the allowlist names, no more often than it says", () => {
    const allowed = new Map(DIRECT_WRITE_ALLOWLIST.map((entry) => [entry.file, entry.writes]));
    const added = found.filter((entry) => (allowed.get(entry.file) ?? 0) < entry.writes).map((entry) => `${entry.file}: ${entry.writes} writes, ${allowed.get(entry.file) ?? 0} allowed`);

    assert.deepEqual(added, [], "write through PowerLoom's API (POST /api/runs/{id}/outputs for what a run commits) instead of a new drizzle insert, update or delete");
  });

  it("are no longer made by an allowlisted file that has fewer or none: remove the entry or lower its count", () => {
    const seen = new Map(found.map((entry) => [entry.file, entry.writes]));
    const stale = DIRECT_WRITE_ALLOWLIST.filter((entry) => (seen.get(entry.file) ?? 0) < entry.writes).map((entry) => `${entry.file}: ${seen.get(entry.file) ?? 0} writes, ${entry.writes} listed`);

    assert.deepEqual(stale, []);
  });

  it("name the stage that removes each allowed file", () => {
    assert.deepEqual(DIRECT_WRITE_ALLOWLIST.filter((entry) => entry.reason.trim() === ""), []);
  });
});
