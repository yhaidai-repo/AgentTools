import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { originProblem } from "../browserSettings";
import type { CommandContext } from "../models/CommandContext";
import { runCommand } from "./runCommand";
import { saveBrowserSettingsCommand } from "./saveBrowserSettingsCommand";

// The config table as one key → value map.
function contextOf(store: Map<string, unknown>): CommandContext {
  const db = {
    select: () => ({ from: () => ({ where: async () => [...store.entries()].map(([key, value]) => ({ key, value })) }) }),
    insert: () => ({ values: (row: { key: string; value: unknown }) => ({ onConflictDoUpdate: async () => { store.set(row.key, row.value); } }) }),
  };

  return { db } as unknown as CommandContext;
}

describe("originProblem", () => {
  it("accepts origins the proxy matches", () => {
    for (const origin of ["http://localhost:5000", "https://app.example.com", "http://web:3000", "https://*.example.com", "http://127.0.0.1:8080", "http://[::1]:8080"]) {
      assert.equal(originProblem(origin), null, origin);
    }
  });

  it("refuses a host without a scheme, a path, another scheme, every host and a bad port", () => {
    for (const origin of ["localhost:5000", "http://a.com/path", "ftp://a.com", "https://*", "http://a.com:99999"]) {
      assert.notEqual(originProblem(origin), null, origin);
    }
  });
});

describe("browser.saveSettings", () => {
  it("saves the normalized origins and keeps the saved switch when none is given", async () => {
    const store = new Map<string, unknown>([["vault:docs:browser", { enabled: true, allowedOrigins: [] }]]);

    const result = await runCommand(saveBrowserSettingsCommand, contextOf(store), { vault: "docs", allowedOrigins: [" HTTP://Localhost:5000/", "http://localhost:5000", ""] });

    assert.deepEqual(result, { ok: true, value: { enabled: true, allowedOrigins: ["http://localhost:5000"] } });
    assert.deepEqual(store.get("vault:docs:browser"), { enabled: true, allowedOrigins: ["http://localhost:5000"] });
  });

  it("refuses an origin with a path before touching the settings", async () => {
    const store = new Map<string, unknown>();

    const result = await runCommand(saveBrowserSettingsCommand, contextOf(store), { vault: "docs", enabled: true, allowedOrigins: ["http://localhost:5000/app"] });

    assert.match(result.ok ? "" : result.error, /Not an origin/);
    assert.equal(store.size, 0);
  });
});
