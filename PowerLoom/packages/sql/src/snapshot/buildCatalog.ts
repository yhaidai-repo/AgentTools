import type { Catalog } from "./models/Catalog";
import type { CatalogTable } from "./models/CatalogTable";
import type { ForeignKey } from "./models/ForeignKey";

// The catalog queries' rows (see catalogQueries.ts) as a Catalog. Values may arrive as text, so numbers and flags are
// converted here.
export function buildCatalog(tableRows: unknown[][], columnRows: unknown[][], foreignKeyRows: unknown[][]): Catalog {
  const tables = new Map<string, CatalogTable>(tableRows.map((row) => [qualified(row[0], row[1]), { name: qualified(row[0], row[1]), rows: Number(row[2]), columns: [] }]));

  columnRows.forEach((row) => tables.get(qualified(row[0], row[1]))?.columns.push({ name: String(row[2]), type: String(row[3]), nullable: isTrue(row[4]), identity: isTrue(row[5]), computed: isTrue(row[6]) }));

  return { tables: [...tables.values()], foreignKeys: foreignKeysOf(foreignKeyRows) };
}

function foreignKeysOf(rows: unknown[][]): ForeignKey[] {
  const keys = new Map<number, ForeignKey>();

  rows.forEach((row) => {
    const id = Number(row[0]);
    const key = keys.get(id) ?? { id, child: qualified(row[1], row[2]), parent: qualified(row[4], row[5]), columns: [] };

    key.columns.push({ child: String(row[3]), parent: String(row[6]) });
    keys.set(id, key);
  });

  return [...keys.values()];
}

function qualified(schema: unknown, name: unknown): string {
  return `${schema}.${name}`;
}

function isTrue(value: unknown): boolean {
  return value === true || value === 1 || value === "true" || value === "1";
}
