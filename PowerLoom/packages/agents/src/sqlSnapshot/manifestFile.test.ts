import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { parseManifest } from "./manifestFile";
import { snapshotFolder } from "./snapshotFolder";

const valid = { name: "app.demo", source: { connection: "dev" }, include: [{ tables: ["app.*"], where: "TenantId = 1" }], exclude: ["app.Log"], nullify: ["*.CreatedBy"], scrub: [{ column: "app.User.Password", mode: "null" }] };

describe("parseManifest", () => {
  it("accepts a complete manifest", () => {
    const parsed = parseManifest(JSON.stringify(valid));

    assert.equal(parsed.ok, true);
  });

  it("says when the text is not JSON", () => {
    assert.deepEqual(parseManifest("{ nope"), { ok: false, message: "The manifest is not valid JSON." });
  });

  it("names every field that is wrong", () => {
    const parsed = parseManifest(JSON.stringify({ name: "../escape", source: {}, include: [] }));

    assert.equal(parsed.ok, false);
    assert.match(parsed.ok ? "" : parsed.message, /name: use letters/);
    assert.match(parsed.ok ? "" : parsed.message, /source\.connection/);
    assert.match(parsed.ok ? "" : parsed.message, /include/);
  });
});

describe("snapshotFolder", () => {
  it("is a hidden folder per manifest name with the export's UTC time", () => {
    assert.equal(snapshotFolder("app.demo", new Date("2026-11-08T09:05:07.123Z")), ".sql-snapshots/app.demo/20261108T090507Z");
  });
});
