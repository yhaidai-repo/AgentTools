import type { CatalogColumn } from "../models/CatalogColumn";

// SQL Server accepts at most 1000 rows in one VALUES list.
const ROWS_PER_INSERT = 500;

// The INSERT batches of one table, rows already in literal form. An identity column keeps its source values.
export function insertScript(table: string, columns: CatalogColumn[], rows: string[]): string {
  const target = table.split(".").map(bracketed).join(".");
  const list = columns.map((column) => bracketed(column.name)).join(", ");
  const inserts = chunks(rows, ROWS_PER_INSERT).map((chunk) => `INSERT INTO ${target} (${list}) VALUES\n${chunk.join(",\n")};`);
  const hasIdentity = columns.some((column) => column.identity);

  if (!hasIdentity) {
    return `${inserts.join("\n")}\nGO\n`;
  }

  return `SET IDENTITY_INSERT ${target} ON;\n${inserts.join("\n")}\nSET IDENTITY_INSERT ${target} OFF;\nGO\n`;
}

function chunks<T>(items: T[], size: number): T[][] {
  return Array.from({ length: Math.ceil(items.length / size) }, (_, index) => items.slice(index * size, (index + 1) * size));
}

function bracketed(name: string): string {
  return `[${name.replace(/]/g, "]]")}]`;
}
