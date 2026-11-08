import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { buildCatalog } from "../buildCatalog";
import { exportColumnSql } from "./exportColumnSql";
import { exportSnapshot } from "./exportSnapshot";
import { insertScript } from "./insertScript";
import { literalSql } from "./literalSql";
import { scrubTextSql } from "./scrubSql";
import type { SnapshotManifest } from "../models/SnapshotManifest";
import type { SnapshotPlan } from "../models/SnapshotPlan";

const TABLES = [["m", "User", 3]];

const COLUMNS = [
  ["m", "User", "UserId", "int", false, true, false],
  ["m", "User", "Login", "nvarchar", false, false, false],
  ["m", "User", "Password", "nvarchar", false, false, false],
  ["m", "User", "CreatedByUserId", "int", true, false, false],
  ["m", "User", "RowVersion", "timestamp", false, false, false],
  ["m", "User", "Display", "nvarchar", true, false, true],
];

const manifest: SnapshotManifest = {
  name: "demo",
  source: { connection: "dev" },
  include: [{ tables: ["m.*"] }],
  nullify: ["*.CreatedByUserId"],
  scrub: [{ column: "m.User.Password", mode: "constant", value: "it's-{n}" }],
};

const catalog = buildCatalog(TABLES, COLUMNS, []);
const column = (name: string) => catalog.tables[0].columns.find((entry) => entry.name === name)!;

describe("literalSql", () => {
  it("builds the literal on the source: quoted text, plain numbers, ISO dates, hex binary, NULL", () => {
    const text = literalSql({ name: "A", type: "nvarchar", nullable: true, identity: false, computed: false }, "t.[A]");

    assert.match(text, /^CASE WHEN t\.\[A\] IS NULL THEN 'NULL' ELSE 'N''' \+ REPLACE\(CAST\(t\.\[A\] AS nvarchar\(max\)\), '''', ''''''\) \+ '''' END$/);
    assert.match(literalSql({ name: "A", type: "int", nullable: true, identity: false, computed: false }, "x"), /CAST\(x AS varchar\(64\)\)/);
    assert.match(literalSql({ name: "A", type: "datetime2", nullable: true, identity: false, computed: false }, "x"), /CONVERT\(varchar\(40\), x, 126\)/);
    assert.match(literalSql({ name: "A", type: "varbinary", nullable: true, identity: false, computed: false }, "x"), /CONVERT\(varchar\(max\), CAST\(x AS varbinary\(max\)\), 1\)/);
  });
});

describe("exportColumnSql", () => {
  it("empties nullified keys, writes a constant with a row number, and copies the rest", () => {
    assert.equal(exportColumnSql(manifest, "m.User", column("CreatedByUserId")), "'NULL'");
    assert.equal(exportColumnSql(manifest, "m.User", column("Password")), scrubTextSql("it's-{n}"));
    assert.match(exportColumnSql(manifest, "m.User", column("Login")), /^CASE WHEN t\.\[Login\] IS NULL/);
  });

  it("writes a constant even where nullify would empty the column", () => {
    const kept: SnapshotManifest = { ...manifest, nullify: ["*.UserId"], scrub: [{ column: "m.User.UserId", mode: "constant", value: "1" }] };

    assert.equal(exportColumnSql(kept, "m.User", column("UserId")), "'1'");
  });

  it("doubles the quotes of a constant twice: once for the literal it becomes, once for the query", () => {
    assert.equal(scrubTextSql("it's-{n}"), "'N''' + 'it''''s-' + CAST(ROW_NUMBER() OVER (ORDER BY (SELECT NULL)) AS varchar(12)) + '' + ''''");
  });
});

describe("insertScript", () => {
  it("keeps identity values, one INSERT per 500 rows", () => {
    const rows = Array.from({ length: 501 }, (_, index) => `(${index})`);
    const script = insertScript("m.User", [column("UserId")], rows);

    assert.match(script, /^SET IDENTITY_INSERT \[m\]\.\[User\] ON;\nINSERT INTO \[m\]\.\[User\] \(\[UserId\]\) VALUES\n\(0\),/);
    assert.equal(script.match(/INSERT INTO/g)?.length, 2);
    assert.match(script, /SET IDENTITY_INSERT \[m\]\.\[User\] OFF;\nGO\n$/);
  });
});

describe("exportSnapshot", () => {
  it("refuses a plan with an error", async () => {
    const plan: SnapshotPlan = { name: "demo", tables: [], problems: [{ level: "error", message: "x" }] };

    await assert.rejects(() => exportSnapshot(manifest, plan, async () => []), /plan has errors/);
  });

  it("copies computed-free, rowversion-free columns of the tables the plan keeps rows of", async () => {
    const plan: SnapshotPlan = { name: "demo", tables: [{ table: "m.User", rule: { mode: "all" }, sourceRows: 3, keptRows: 2, scrubbed: [] }], problems: [] };
    const asked: string[] = [];
    const run = async (text: string) => {
      if (text.includes("sys.dm_db_partition_stats")) {
        return TABLES;
      }

      if (text.includes("FROM sys.columns")) {
        return COLUMNS;
      }

      if (text.includes("sys.foreign_keys")) {
        return [];
      }

      asked.push(text);

      return [["(1, N'a', N'x-1', NULL)"], ["(2, N'b', N'x-2', NULL)"]];
    };
    const data = await exportSnapshot(manifest, plan, run);

    assert.equal(data.tables.length, 1);
    assert.equal(data.tables[0].rows, 2);
    assert.match(data.tables[0].script, /INSERT INTO \[m\]\.\[User\] \(\[UserId\], \[Login\], \[Password\], \[CreatedByUserId\]\) VALUES\n\(1, N'a', N'x-1', NULL\),\n\(2, N'b', N'x-2', NULL\);/);
    assert.doesNotMatch(asked[0], /RowVersion|Display/);
    assert.match(asked[0], /SELECT N'\(' \+ /);
  });
});
