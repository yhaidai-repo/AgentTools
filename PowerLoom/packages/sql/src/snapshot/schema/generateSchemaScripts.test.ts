import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { readOnlyProblem } from "../../readOnlyStatement";
import { generateSchemaScripts } from "./generateSchemaScripts";
import {
  CHECK_DEFINITIONS_SQL,
  COLUMN_DEFINITIONS_SQL,
  FOREIGN_KEY_DEFINITIONS_SQL,
  INDEX_DEFINITIONS_SQL,
  MODULE_DEFINITIONS_SQL,
  SCHEMA_NAMES_SQL,
  TABLE_DEFINITIONS_SQL,
  UNSUPPORTED_OBJECTS_SQL,
} from "./schemaQueries";
import type { SqlRunner } from "../models/SqlRunner";

const NONE = null;

// schema, table, memory-optimized, temporal type
const TABLES = [
  ["sales", "Customer", false, 0],
  ["sales", "OrderLine", false, 0],
  ["sales", "Order", false, 0],
];

// schema, table, column, type, user-defined, base type, max length, precision, scale, nullable, identity, seed, increment,
// computed, expression, persisted, collation, default name, default definition
const COLUMNS = [
  ["sales", "Customer", "CustomerId", "int", false, "int", 4, 10, 0, false, true, "100", "5", false, NONE, NONE, NONE, NONE, NONE],
  ["sales", "Customer", "Name", "nvarchar", false, "nvarchar", 100, 0, 0, false, false, NONE, NONE, false, NONE, NONE, "Latin1_General_BIN", NONE, NONE],
  ["sales", "Customer", "Active", "bit", false, "bit", 1, 1, 0, false, false, NONE, NONE, false, NONE, NONE, NONE, "DF_Customer_Active", "((1))"],
  ["sales", "Customer", "Notes", "varchar", false, "varchar", -1, 0, 0, true, false, NONE, NONE, false, NONE, NONE, NONE, NONE, NONE],
  ["sales", "Customer", "NameLength", "int", false, "int", 4, 10, 0, true, false, NONE, NONE, true, "(len([Name]))", true, NONE, NONE, NONE],
  ["sales", "OrderLine", "OrderId", "int", false, "int", 4, 10, 0, false, false, NONE, NONE, false, NONE, NONE, NONE, NONE, NONE],
  ["sales", "OrderLine", "LineNo", "smallint", false, "smallint", 2, 5, 0, false, false, NONE, NONE, false, NONE, NONE, NONE, NONE, NONE],
  ["sales", "OrderLine", "Price", "decimal", false, "decimal", 9, 18, 4, false, false, NONE, NONE, false, NONE, NONE, NONE, NONE, NONE],
  ["sales", "OrderLine", "Code", "char", false, "char", 3, 0, 0, true, false, NONE, NONE, false, NONE, NONE, NONE, NONE, NONE],
  ["sales", "Order", "OrderId", "int", false, "int", 4, 10, 0, false, true, "1", "1", false, NONE, NONE, NONE, NONE, NONE],
  ["sales", "Order", "CustomerId", "int", false, "int", 4, 10, 0, false, false, NONE, NONE, false, NONE, NONE, NONE, NONE, NONE],
  ["sales", "Order", "Quantity", "int", false, "int", 4, 10, 0, false, false, NONE, NONE, false, NONE, NONE, NONE, NONE, NONE],
  ["sales", "Order", "PlacedAt", "datetime2", false, "datetime2", 8, 27, 3, false, false, NONE, NONE, false, NONE, NONE, NONE, NONE, NONE],
];

// schema, table, index, type, unique, primary key, unique constraint, disabled, filter, data space type, column,
// key ordinal, descending, included
const INDEXES = [
  ["sales", "Customer", "PK_Customer", 1, true, true, false, false, NONE, "FG", "CustomerId", 1, false, false],
  ["sales", "Customer", "UQ_Customer_Name", 2, true, false, true, false, NONE, "FG", "Name", 1, false, false],
  ["sales", "Customer", "IX_Customer_Active", 2, true, false, false, false, "([Active]=(1))", "FG", "Name", 1, false, false],
  ["sales", "Customer", "IX_Customer_Active", 2, true, false, false, false, "([Active]=(1))", "FG", "Notes", 0, false, true],
  ["sales", "OrderLine", "PK_OrderLine", 2, true, true, false, false, NONE, "FG", "OrderId", 1, false, false],
  ["sales", "OrderLine", "PK_OrderLine", 2, true, true, false, false, NONE, "FG", "LineNo", 2, true, false],
  ["sales", "Order", "PK_Order", 1, true, true, false, false, NONE, "FG", "OrderId", 1, false, false],
  ["sales", "Order", "CCI_Order", 5, false, false, false, false, NONE, "FG", "PlacedAt", 0, false, false],
];

// key id, name, schema, table, column, referenced schema, referenced table, referenced column, delete action, update
// action, disabled
const FOREIGN_KEYS = [
  [1, "FK_Order_Customer", "sales", "Order", "CustomerId", "sales", "Customer", "CustomerId", 1, 0, false],
  [2, "FK_OrderLine_Order", "sales", "OrderLine", "OrderId", "sales", "Order", "OrderId", 0, 2, true],
];

const CHECKS = [["sales", "Order", "CK_Order_Quantity", "([Quantity]>(0))", false]];

// schema, name, type, quoted identifier, ansi nulls, definition, disabled, parent schema, parent name
const MODULES = [
  ["sales", "fn_Total", "FN", true, true, "CREATE FUNCTION sales.fn_Total() RETURNS int AS BEGIN RETURN 1 END", 0, NONE, NONE],
  ["sales", "usp_Orders", "P ", false, true, "CREATE PROCEDURE sales.usp_Orders AS SELECT 1", 0, NONE, NONE],
  ["sales", "trg_Order", "TR", true, true, "CREATE TRIGGER sales.trg_Order ON sales.[Order] AFTER INSERT AS SELECT 1", 1, "sales", "Order"],
  ["dbo", "sp_creatediagram", "P ", true, true, NONE, 0, NONE, NONE],
];

const UNSUPPORTED = [
  ["full-text catalog", "DocCatalog"],
  ["sequence object", "sales.OrderNumbers"],
];

const ANSWERS = new Map<string, unknown[][]>([
  [SCHEMA_NAMES_SQL, [["sales"]]],
  [TABLE_DEFINITIONS_SQL, TABLES],
  [COLUMN_DEFINITIONS_SQL, COLUMNS],
  [INDEX_DEFINITIONS_SQL, INDEXES],
  [FOREIGN_KEY_DEFINITIONS_SQL, FOREIGN_KEYS],
  [CHECK_DEFINITIONS_SQL, CHECKS],
  [MODULE_DEFINITIONS_SQL, MODULES.filter((module) => module[5] !== NONE)],
  [UNSUPPORTED_OBJECTS_SQL, UNSUPPORTED],
]);

const run: SqlRunner = async (text) => ANSWERS.get(text) ?? [];

describe("generateSchemaScripts", () => {
  it("creates the schemas, then the functions, then the tables, each in its own batch", async () => {
    const { preData } = await generateSchemaScripts(run);

    assert.match(preData, /CREATE SCHEMA \[sales\]\nGO\n/);
    assert.ok(preData.indexOf("CREATE SCHEMA") < preData.indexOf("CREATE FUNCTION"));
    assert.ok(preData.indexOf("CREATE FUNCTION") < preData.indexOf("CREATE TABLE"));
    assert.match(preData, /SET QUOTED_IDENTIFIER ON\nSET ANSI_NULLS ON\nGO\n\nCREATE FUNCTION/);
  });

  it("writes identity, default, collation and computed columns", async () => {
    const { preData } = await generateSchemaScripts(run);

    assert.match(preData, /CREATE TABLE \[sales\]\.\[Customer\] \(\n/);
    assert.match(preData, /\n {2}\[CustomerId\] int IDENTITY\(100, 5\) NOT NULL,\n/);
    assert.match(preData, /\n {2}\[Name\] nvarchar\(50\) COLLATE Latin1_General_BIN NOT NULL,\n/);
    assert.match(preData, /\n {2}\[Active\] bit NOT NULL CONSTRAINT \[DF_Customer_Active\] DEFAULT \(\(1\)\),\n/);
    assert.match(preData, /\n {2}\[Notes\] varchar\(max\) NULL,\n/);
    assert.match(preData, /\n {2}\[NameLength\] AS \(len\(\[Name\]\)\) PERSISTED,\n/);
  });

  it("writes lengths, precision and scale per type", async () => {
    const { preData } = await generateSchemaScripts(run);

    assert.match(preData, /\[Price\] decimal\(18, 4\) NOT NULL/);
    assert.match(preData, /\[Code\] char\(3\) NULL/);
    assert.match(preData, /\[PlacedAt\] datetime2\(3\) NOT NULL/);
  });

  it("puts the primary key in the table, composite and with the source's order and clustering", async () => {
    const { preData } = await generateSchemaScripts(run);

    assert.match(preData, /CONSTRAINT \[PK_OrderLine\] PRIMARY KEY NONCLUSTERED \(\[OrderId\] ASC, \[LineNo\] DESC\)\n\)/);
    assert.match(preData, /CONSTRAINT \[PK_Customer\] PRIMARY KEY CLUSTERED \(\[CustomerId\] ASC\)\n\)/);
  });

  it("keeps foreign keys and other indexes out of the pre-data script", async () => {
    const { preData } = await generateSchemaScripts(run);

    assert.doesNotMatch(preData, /FOREIGN KEY|CREATE UNIQUE|CREATE NONCLUSTERED|UNIQUE NONCLUSTERED|CHECK/);
  });

  it("writes the unique constraint and the filtered unique index with included columns", async () => {
    const { postData } = await generateSchemaScripts(run);

    assert.match(postData, /ALTER TABLE \[sales\]\.\[Customer\] ADD CONSTRAINT \[UQ_Customer_Name\] UNIQUE NONCLUSTERED \(\[Name\] ASC\)\nGO\n/);
    assert.match(postData, /CREATE UNIQUE NONCLUSTERED INDEX \[IX_Customer_Active\] ON \[sales\]\.\[Customer\] \(\[Name\] ASC\)\nINCLUDE \(\[Notes\]\)\nWHERE \(\[Active\]=\(1\)\)\nGO\n/);
  });

  it("writes a cascading foreign key checked, and a disabled one unchecked then disabled", async () => {
    const { postData } = await generateSchemaScripts(run);

    assert.match(postData, /ALTER TABLE \[sales\]\.\[Order\] WITH CHECK ADD CONSTRAINT \[FK_Order_Customer\]\n {2}FOREIGN KEY \(\[CustomerId\]\) REFERENCES \[sales\]\.\[Customer\] \(\[CustomerId\]\)\n {2}ON DELETE CASCADE\nGO\n/);
    assert.match(postData, /ALTER TABLE \[sales\]\.\[OrderLine\] WITH NOCHECK ADD CONSTRAINT \[FK_OrderLine_Order\]\n {2}FOREIGN KEY .*\n {2}ON UPDATE SET NULL\nALTER TABLE \[sales\]\.\[OrderLine\] NOCHECK CONSTRAINT \[FK_OrderLine_Order\]\nGO\n/);
  });

  it("writes the check constraint", async () => {
    const { postData } = await generateSchemaScripts(run);

    assert.match(postData, /ALTER TABLE \[sales\]\.\[Order\] WITH CHECK ADD CONSTRAINT \[CK_Order_Quantity\] CHECK \(\[Quantity\]>\(0\)\)\nGO\n/);
  });

  it("creates a procedure under the settings it was created with, in a batch of its own", async () => {
    const { postData } = await generateSchemaScripts(run);

    assert.match(postData, /SET QUOTED_IDENTIFIER OFF\nSET ANSI_NULLS ON\nGO\n\nCREATE PROCEDURE sales\.usp_Orders AS SELECT 1\nGO\n/);
  });

  it("creates the triggers last and disables the ones that are disabled in the source", async () => {
    const { postData } = await generateSchemaScripts(run);

    assert.ok(postData.indexOf("CREATE PROCEDURE") < postData.indexOf("CREATE TRIGGER"));
    assert.ok(postData.indexOf("CREATE TRIGGER") < postData.indexOf("DISABLE TRIGGER"));
    assert.match(postData, /DISABLE TRIGGER \[sales\]\.\[trg_Order\] ON \[sales\]\.\[Order\]\nGO\n$/);
  });

  it("orders indexes, foreign keys, checks and modules so each finds what it needs", async () => {
    const { postData } = await generateSchemaScripts(run);
    const positions = ["UNIQUE NONCLUSTERED", "FOREIGN KEY", "CHECK (", "CREATE PROCEDURE", "CREATE TRIGGER"].map((text) => postData.indexOf(text));

    assert.deepEqual(positions, [...positions].sort((a, b) => a - b));
    assert.equal(positions.includes(-1), false);
  });

  it("warns about what it does not generate and still produces both scripts", async () => {
    const { preData, postData, warnings } = await generateSchemaScripts(run);

    assert.ok(preData.length > 0 && postData.length > 0);
    assert.ok(warnings.includes("full-text catalog DocCatalog was not generated."));
    assert.ok(warnings.includes("sequence object sales.OrderNumbers was not generated."));
    assert.ok(warnings.includes("clustered columnstore index CCI_Order on [sales].[Order] was not generated."));
    assert.doesNotMatch(postData, /CCI_Order/);
  });

  it("quotes names with brackets and doubles a closing bracket", async () => {
    const odd: SqlRunner = async (text) => {
      if (text === TABLE_DEFINITIONS_SQL) {
        return [["we]ird", "ta]ble", false, 0]];
      }

      if (text === COLUMN_DEFINITIONS_SQL) {
        return [["we]ird", "ta]ble", "co]l", "int", false, "int", 4, 10, 0, true, false, NONE, NONE, false, NONE, NONE, NONE, NONE, NONE]];
      }

      return [];
    };
    const { preData } = await generateSchemaScripts(odd);

    assert.match(preData, /CREATE TABLE \[we\]\]ird\]\.\[ta\]\]ble\] \(\n {2}\[co\]\]l\] int NULL\n\)/);
  });

  it("warns about memory-optimized tables, user-defined types and encrypted modules", async () => {
    const special: SqlRunner = async (text) => {
      const rows: Record<string, unknown[][]> = {
        [TABLE_DEFINITIONS_SQL]: [["dbo", "Hot", true, 0]],
        [COLUMN_DEFINITIONS_SQL]: [["dbo", "Hot", "Phone", "PhoneNumber", true, "varchar", 20, 0, 0, true, false, NONE, NONE, false, NONE, NONE, NONE, NONE, NONE]],
        [MODULE_DEFINITIONS_SQL]: [["dbo", "usp_Secret", "P ", true, true, NONE, 0, NONE, NONE]],
      };

      return rows[text] ?? [];
    };
    const { preData, postData, warnings } = await generateSchemaScripts(special);

    assert.match(preData, /\[Phone\] varchar\(20\) NULL/);
    assert.doesNotMatch(postData, /usp_Secret/);
    assert.equal(warnings.length, 3);
    assert.match(warnings.join("\n"), /\[dbo\]\.\[Hot\] is memory-optimized/);
    assert.match(warnings.join("\n"), /user-defined type PhoneNumber/);
    assert.match(warnings.join("\n"), /encrypted module \[dbo\]\.\[usp_Secret\] was not generated/);
  });
});

describe("schema catalog queries", () => {
  const queries = {
    SCHEMA_NAMES_SQL,
    TABLE_DEFINITIONS_SQL,
    COLUMN_DEFINITIONS_SQL,
    INDEX_DEFINITIONS_SQL,
    FOREIGN_KEY_DEFINITIONS_SQL,
    CHECK_DEFINITIONS_SQL,
    MODULE_DEFINITIONS_SQL,
    UNSUPPORTED_OBJECTS_SQL,
  };

  for (const [name, sql] of Object.entries(queries)) {
    it(`${name} is one read-only query that ends in ORDER BY`, () => {
      assert.equal(readOnlyProblem(sql), null);
      assert.match(sql, /ORDER BY [^\n]+$/);
    });
  }
});
