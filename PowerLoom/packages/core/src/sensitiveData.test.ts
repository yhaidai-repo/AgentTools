import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { PowerLoomDb } from "@powerloom/db";
import { GLOBAL_SENSITIVE_TYPES, effectiveSensitiveTypes, readSensitiveSettings, saveSensitiveSettings, sensitiveTypesInput } from "./sensitiveData";

// The config table as one key → value map.
function dbOf(store: Map<string, unknown>): PowerLoomDb {
  const db = {
    select: () => ({ from: () => ({ where: async () => [...store.entries()].map(([key, value]) => ({ key, value })) }) }),
    insert: () => ({ values: (row: { key: string; value: unknown }) => ({ onConflictDoUpdate: async () => { store.set(row.key, row.value); } }) }),
  };

  return db as unknown as PowerLoomDb;
}

describe("effectiveSensitiveTypes", () => {
  it("is the global types alone when the vault and the task add nothing", () => {
    assert.deepEqual(effectiveSensitiveTypes([], []), [...GLOBAL_SENSITIVE_TYPES]);
  });

  it("keeps the vault's and the task's additions after the global types, in that order", () => {
    assert.deepEqual(effectiveSensitiveTypes(["phi"], []), [...GLOBAL_SENSITIVE_TYPES, "phi"]);
    assert.deepEqual(effectiveSensitiveTypes([], ["phi"]), [...GLOBAL_SENSITIVE_TYPES, "phi"]);
  });

  it("lists a type once however many levels name it", () => {
    const types = effectiveSensitiveTypes(["phi", "secrets"], ["phi", "hostnames"]);

    assert.equal(new Set(types).size, types.length);
    assert.deepEqual(types, [...GLOBAL_SENSITIVE_TYPES, "phi"]);
  });

  it("keeps every global and vault type whatever the task sends", () => {
    const types = effectiveSensitiveTypes(["phi"], []);

    for (const type of [...GLOBAL_SENSITIVE_TYPES, "phi"]) {
      assert.ok(types.includes(type as never), type);
    }
  });
});

describe("sensitiveTypesInput", () => {
  it("accepts the known types", () => {
    assert.deepEqual(sensitiveTypesInput.parse(["phi", "secrets"]), ["phi", "secrets"]);
  });

  it("refuses an unknown type with a readable message", () => {
    const parsed = sensitiveTypesInput.safeParse(["phi", "passwords"]);

    assert.equal(parsed.success, false);
    assert.match(parsed.success ? "" : parsed.error.issues[0].message, /Unknown sensitive data type; use server-names/);
  });
});

describe("sensitive settings", () => {
  it("default to no additions", async () => {
    assert.deepEqual(await readSensitiveSettings(dbOf(new Map()), "docs"), { additionalTypes: [] });
  });

  it("read back what was saved for the vault", async () => {
    const db = dbOf(new Map());

    await saveSensitiveSettings(db, "docs", { additionalTypes: ["phi"] });

    assert.deepEqual(await readSensitiveSettings(db, "docs"), { additionalTypes: ["phi"] });
  });
});
