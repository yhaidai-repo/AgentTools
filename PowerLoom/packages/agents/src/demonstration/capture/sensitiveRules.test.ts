import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { SensitiveType } from "@powerloom/core";
import { detectionOf, SENSITIVE_RULES } from "./sensitiveRules";
import { sensitiveBoxesScript } from "./sensitiveScript";

function matches(type: SensitiveType, text: string): string[] {
  return SENSITIVE_RULES[type].patterns.flatMap((pattern) => [...text.matchAll(pattern)].map((match) => match[0]));
}

describe("sensitive rules", () => {
  const found: [SensitiveType, string, string][] = [
    ["hostnames", "http://searxng.example.test:8080/search", "searxng.example.test"],
    ["hostnames", "sql01.corp.example.com is down", "sql01.corp.example.com"],
    ["hostnames", "from 10.9.81.97 today", "10.9.81.97"],
    ["hostnames", "open localhost now", "localhost"],
    ["server-names", "reach searxng:8080 first", "searxng"],
    ["server-names", "Server=db01,1433;Database=App", "db01,1433"],
    ["server-names", "share \\\\fileserver01\\docs", "\\\\fileserver01"],
    ["server-names", "connected to PVS-SQL-for-azure", "PVS-SQL-for-azure"],
    ["secrets", "token ghp_abcdefghijklmnopqrstuvwxyz0123", "ghp_abcdefghijklmnopqrstuvwxyz0123"],
    ["secrets", "password=hunter2;", "hunter2;"],
    ["secrets", "Authorization: Bearer abcdefghijklmnop123456", "abcdefghijklmnop123456"],
    ["secrets", "key 0123456789abcdef0123456789abcdef", "0123456789abcdef0123456789abcdef"],
    ["addresses", "write to jane.doe@example.com today", "jane.doe@example.com"],
    ["addresses", "lives at 12 Oak Tree Road now", "12 Oak Tree Road"],
    ["addresses", "in Austin, TX 73301", "Austin, TX 73301"],
  ];

  for (const [type, text, value] of found) {
    it(`finds ${value} as ${type}, and only that part`, () => {
      assert.ok(matches(type, text).includes(value), matches(type, text).join(" | "));
    });
  }

  const ordinary = ["Settings", "Data access", "package.json", "System.IO", "agents.md", "version 1.2.3", "12/31/2026", "10:30", "Save", "Searches per run 20", "45 frames", "commit a5d88707", "Open the Tech-writer agent", "Changes apply to the next run"];

  for (const text of ordinary) {
    it(`leaves "${text}" alone`, () => {
      const hits = Object.keys(SENSITIVE_RULES).flatMap((type) => matches(type as SensitiveType, text));

      assert.deepEqual(hits, []);
    });
  }

  it("gives each type's rules, as text the page can rebuild", () => {
    const detection = detectionOf(["addresses"]);

    assert.ok(detection.labels.includes("Zip Code"));
    assert.ok(detection.patterns.every((pattern) => new RegExp(pattern.source, pattern.flags).flags.includes("g")));
  });

  it("carries the page script as valid code that returns an error instead of throwing", () => {
    const script = sensitiveBoxesScript(["hostnames", "addresses"]);
    const run = new Function("document", "window", `return (${script})();`);

    assert.match(run({}, { scrollX: 0, scrollY: 0 }).error, /detection failed/);
  });
});
