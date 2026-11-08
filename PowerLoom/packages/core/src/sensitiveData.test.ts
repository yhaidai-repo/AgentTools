import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { PowerLoomDb } from "@powerloom/db";
import { NO_OPERATIONS_SAVED } from "./operationsSettings";
import { DEFAULT_GLOBAL_SENSITIVE_TYPES, LOCKED_SENSITIVE_TYPE, effectiveSensitiveTypes, globalSensitiveTypes, globalSensitiveTypesInput, readGlobalSensitiveTypes, readSensitiveSettings, saveSensitiveSettings, sensitiveTypesInput } from "./sensitiveData";

// The config table as one key → value map.
function dbOf(store: Map<string, unknown>): PowerLoomDb {
  const db = {
    select: () => ({ from: () => ({ where: async () => [...store.entries()].map(([key, value]) => ({ key, value })) }) }),
    insert: () => ({ values: (row: { key: string; value: unknown }) => ({ onConflictDoUpdate: async () => { store.set(row.key, row.value); } }) }),
  };

  return db as unknown as PowerLoomDb;
}

const DEFAULTS = [...DEFAULT_GLOBAL_SENSITIVE_TYPES];

describe("effectiveSensitiveTypes", () => {
  it("is the PowerLoom-wide types alone when the vault and the task add nothing", () => {
    assert.deepEqual(effectiveSensitiveTypes(DEFAULTS, [], []), DEFAULTS);
  });

  it("keeps the vault's and the task's additions after the PowerLoom-wide types, in that order", () => {
    assert.deepEqual(effectiveSensitiveTypes(DEFAULTS, ["phi"], []), [...DEFAULTS, "phi"]);
    assert.deepEqual(effectiveSensitiveTypes(DEFAULTS, [], ["phi"]), [...DEFAULTS, "phi"]);
  });

  it("lists a type once however many levels name it", () => {
    const types = effectiveSensitiveTypes(DEFAULTS, ["phi", "secrets"], ["phi", "hostnames"]);

    assert.equal(new Set(types).size, types.length);
    assert.deepEqual(types, [...DEFAULTS, "phi"]);
  });

  it("keeps every PowerLoom-wide and vault type whatever the task sends", () => {
    const types = effectiveSensitiveTypes(DEFAULTS, ["phi"], []);

    for (const type of [...DEFAULTS, "phi"]) {
      assert.ok(types.includes(type as never), type);
    }
  });

  it("doesn't hide a type the PowerLoom-wide setting unticked, while the vault's own types and secrets stay", () => {
    const types = effectiveSensitiveTypes(["secrets", "addresses"], ["phi"], []);

    assert.deepEqual(types, ["secrets", "addresses", "phi"]);
    assert.ok(!types.includes("hostnames"));
    assert.ok(!types.includes("real-names"));
    assert.ok(!types.includes("server-names"));
  });

  it("hides secrets even when the PowerLoom-wide list is empty", () => {
    assert.deepEqual(effectiveSensitiveTypes([], [], []), ["secrets"]);
  });

  it("lets the task add back a type the PowerLoom-wide setting unticked", () => {
    assert.deepEqual(effectiveSensitiveTypes(["secrets"], [], ["hostnames"]), ["secrets", "hostnames"]);
  });
});

describe("globalSensitiveTypes", () => {
  it("is every default type until a list is chosen", () => {
    assert.deepEqual(globalSensitiveTypes(null), DEFAULTS);
    assert.deepEqual(globalSensitiveTypes(undefined), DEFAULTS);
  });

  it("adds the locked type to a chosen list that leaves it out", () => {
    assert.deepEqual(globalSensitiveTypes(["hostnames"]), ["hostnames", LOCKED_SENSITIVE_TYPE]);
  });

  it("lists a type once and ignores one that is not a PowerLoom-wide type", () => {
    assert.deepEqual(globalSensitiveTypes(["secrets", "secrets", "phi"]), ["secrets"]);
  });
});

describe("globalSensitiveTypesInput", () => {
  it("accepts the default types and refuses phi, which only a vault or a task adds", () => {
    assert.equal(globalSensitiveTypesInput.safeParse(["hostnames", "secrets"]).success, true);
    assert.equal(globalSensitiveTypesInput.safeParse(["phi"]).success, false);
  });
});

describe("readGlobalSensitiveTypes", () => {
  it("is every default type while nothing is saved", async () => {
    assert.deepEqual(await readGlobalSensitiveTypes(dbOf(new Map())), DEFAULTS);
  });

  it("is the saved list with secrets, even when the stored record left it out", async () => {
    const store = new Map<string, unknown>([["operations", { ...NO_OPERATIONS_SAVED, alwaysHiddenTypes: ["addresses"] }]]);

    assert.deepEqual(await readGlobalSensitiveTypes(dbOf(store)), ["secrets", "addresses"]);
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
