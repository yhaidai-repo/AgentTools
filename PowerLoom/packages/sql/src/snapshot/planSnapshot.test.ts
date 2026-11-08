import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { buildCatalog } from "./buildCatalog";
import { buildKeepGraph, keepOrder } from "./keepGraph";
import { keepCountSql } from "./keepCountSql";
import { patternMatches } from "./tablePatterns";
import { planReport } from "./planReport";
import { planSnapshot } from "./planSnapshot";
import { tableRulesOf } from "./tableRules";
import type { SnapshotManifest } from "./models/SnapshotManifest";

const TABLES = [
  ["m", "Tenant", 3],
  ["m", "User", 5],
  ["d", "Facility", 10],
  ["d", "FacilityUser", 20],
  ["l", "Event", 1000],
];

const COLUMNS = [
  ["m", "Tenant", "TenantId", "int", false],
  ["m", "User", "UserId", "int", false],
  ["m", "User", "TenantId", "int", true],
  ["m", "User", "Password", "nvarchar", true],
  ["d", "Facility", "FacilityId", "int", false],
  ["d", "Facility", "TenantId", "int", false],
  ["d", "Facility", "CreatedByUserId", "int", true],
  ["d", "FacilityUser", "FacilityId", "int", false],
  ["d", "FacilityUser", "UserId", "int", false],
  ["l", "Event", "EventId", "int", false],
];

const FOREIGN_KEYS = [
  [1, "m", "User", "TenantId", "m", "Tenant", "TenantId"],
  [2, "d", "Facility", "TenantId", "m", "Tenant", "TenantId"],
  [3, "d", "Facility", "CreatedByUserId", "m", "User", "UserId"],
  [4, "d", "FacilityUser", "FacilityId", "d", "Facility", "FacilityId"],
  [5, "d", "FacilityUser", "UserId", "m", "User", "UserId"],
];

const catalog = buildCatalog(TABLES, COLUMNS, FOREIGN_KEYS);

const manifest: SnapshotManifest = {
  name: "demo",
  source: { connection: "dev" },
  include: [
    { tables: ["m.*", "d.*"] },
    { tables: ["m.Tenant"], where: "TenantId = 1" },
    { tables: ["m.User"], where: "UserId IN (1, 2)" },
  ],
  nullify: ["*.CreatedByUserId"],
  scrub: [{ column: "m.User.Password", mode: "null" }],
};

describe("patternMatches", () => {
  it("treats * as any text, ignoring case, and . as a plain dot", () => {
    assert.equal(patternMatches("m.*", "M.Tenant"), true);
    assert.equal(patternMatches("*.CreatedByUserId", "d.Facility.CreatedByUserId"), true);
    assert.equal(patternMatches("m.Tenant", "mxTenant"), false);
  });
});

describe("keepCountSql", () => {
  it("keeps a table's own rows only when each parent row is kept, and lets empty keys stay", () => {
    const rules = tableRulesOf(manifest, catalog.tables.map((table) => table.name));
    const graph = buildKeepGraph(catalog, rules, (column) => column.endsWith(".CreatedByUserId"));
    const { order, cycle } = keepOrder(graph, "d.FacilityUser");
    const sql = keepCountSql(graph, order, "d.FacilityUser");

    assert.equal(cycle, undefined);
    assert.deepEqual(order, ["m.Tenant", "d.Facility", "m.User", "d.FacilityUser"]);
    assert.match(sql, /k_m_Tenant AS \(SELECT t\.\* FROM \[m\]\.\[Tenant\] t WHERE \(TenantId = 1\)\)/);
    assert.match(sql, /k_m_User AS .*\(t\.\[TenantId\] IS NULL OR EXISTS \(SELECT 1 FROM k_m_Tenant p WHERE p\.\[TenantId\] = t\.\[TenantId\]\)\)/);
    assert.doesNotMatch(sql, /CreatedByUserId/);
  });

  it("keeps every row of a table without a where or a parent", () => {
    const rules = tableRulesOf(manifest, catalog.tables.map((table) => table.name));
    const graph = buildKeepGraph(catalog, new Map([...rules, ["l.Event", { mode: "all" as const }]]), () => false);

    assert.match(keepCountSql(graph, ["l.Event"], "l.Event"), /k_l_Event AS \(SELECT t\.\* FROM \[l\]\.\[Event\] t WHERE 1 = 1\)/);
  });

  it("reports a cycle of foreign keys instead of looping", () => {
    const rules = tableRulesOf(manifest, catalog.tables.map((table) => table.name));
    const graph = buildKeepGraph(catalog, rules, () => false);

    graph.get("m.User")!.links.push({ parent: "d.Facility", pairs: [{ child: "TenantId", parent: "FacilityId" }] });

    assert.equal(typeof keepOrder(graph, "d.Facility").cycle, "string");
  });
});

describe("planSnapshot", () => {
  it("counts the kept rows of every table with rows and leaves the others schema only", async () => {
    const asked: string[] = [];
    const run = async (text: string) => answer(text, asked);
    const plan = await planSnapshot(manifest, run);
    const kept = Object.fromEntries(plan.tables.map((table) => [table.table, table.keptRows]));

    assert.deepEqual(kept, { "m.Tenant": 1, "m.User": 1, "d.Facility": 1, "d.FacilityUser": 1, "l.Event": undefined });
    assert.equal(plan.problems.some((problem) => problem.level === "error"), false);
  });

  it("blocks the export while a secret column of a table with rows has no scrub rule", async () => {
    const plan = await planSnapshot({ ...manifest, scrub: [] }, async (text) => answer(text, []));

    assert.deepEqual(plan.problems.filter((problem) => problem.level === "error").map((problem) => problem.message), [
      "m.User.Password looks like a secret and has no scrub rule: empty it, replace it, or keep it with a reason.",
    ]);
  });

  it("blocks the export when nullify reaches a NOT NULL column that has no constant, and accepts one that has", async () => {
    const strict: SnapshotManifest = { ...manifest, nullify: ["d.Facility.TenantId"] };
    const refused = await planSnapshot(strict, async (text) => answer(text, []));
    const accepted = await planSnapshot({ ...strict, scrub: [...(manifest.scrub ?? []), { column: "d.Facility.TenantId", mode: "constant", value: "1" }] }, async (text) => answer(text, []));

    assert.deepEqual(refused.problems.filter((problem) => problem.level === "error").map((problem) => problem.message), [
      "d.Facility.TenantId is in nullify but cannot be empty (it is NOT NULL): give it a constant in scrub.",
    ]);
    assert.equal(accepted.problems.some((problem) => problem.level === "error"), false);
  });

  it("reports patterns that match nothing, refused predicates and scrub rules that break the schema", async () => {
    const broken: SnapshotManifest = {
      ...manifest,
      include: [{ tables: ["nope.*"] }, { tables: ["m.User"], where: "1 = 1; DROP TABLE m.User" }],
      scrub: [{ column: "m.User.Missing", mode: "null" }, { column: "m.Tenant.TenantId", mode: "null" }, { column: "m.User.Password", mode: "keep" }],
    };
    const plan = await planSnapshot(broken, async (text) => answer(text, []));
    const errors = plan.problems.filter((problem) => problem.level === "error").map((problem) => problem.message);

    assert.equal(errors.length, 5);
    assert.match(errors.join("\n"), /"nope\.\*" matches nothing/);
    assert.match(errors.join("\n"), /One statement per query/);
    assert.match(errors.join("\n"), /m\.User\.Missing, which is not a column/);
    assert.match(errors.join("\n"), /m\.Tenant\.TenantId cannot be empty/);
    assert.match(errors.join("\n"), /must say why/);
  });
});

describe("planReport", () => {
  it("opens with the verdict and lists the tables that have rows", async () => {
    const plan = await planSnapshot(manifest, async (text) => answer(text, []));
    const report = planReport(plan);

    assert.match(report, /^# Snapshot plan: demo\n\nReady to export\. 4 of 5 tables have rows \(about 4 of 38\); the other 1 are schema only\./);
    assert.match(report, /\| m\.User \| filtered \| 5 \| 1 \| Password \|/);
  });
});

function answer(text: string, asked: string[]): unknown[][] {
  if (text.includes("sys.dm_db_partition_stats")) {
    return TABLES;
  }

  if (text.includes("FROM sys.columns")) {
    return COLUMNS;
  }

  if (text.includes("sys.foreign_keys")) {
    return FOREIGN_KEYS;
  }

  asked.push(text);

  return [[1]];
}
