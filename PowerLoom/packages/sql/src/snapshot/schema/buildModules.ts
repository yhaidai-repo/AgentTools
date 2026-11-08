import { flagOf } from "./flagOf";
import { optionalTextOf } from "./optionalTextOf";
import { qualifiedName } from "./qualifiedName";
import { textOf } from "./textOf";
import type { SchemaModule } from "./models/SchemaModule";
import type { UnsupportedObject } from "./models/UnsupportedObject";

// The rows of MODULE_DEFINITIONS_SQL. A module without text is encrypted: it cannot be copied and is reported instead.
export function buildModules(rows: unknown[][]): { modules: SchemaModule[]; encrypted: UnsupportedObject[] } {
  const withText = rows.filter((row) => row[5] !== null && row[5] !== undefined);
  const withoutText = rows.filter((row) => row[5] === null || row[5] === undefined);

  return { modules: withText.map(moduleOf), encrypted: withoutText.map(encryptedOf) };
}

function moduleOf(row: unknown[]): SchemaModule {
  return {
    schema: textOf(row[0]),
    name: textOf(row[1]),
    type: textOf(row[2]).trim(),
    quotedIdentifier: flagOf(row[3]),
    ansiNulls: flagOf(row[4]),
    definition: textOf(row[5]),
    disabled: flagOf(row[6]),
    parentSchema: optionalTextOf(row[7]),
    parentName: optionalTextOf(row[8]),
  };
}

function encryptedOf(row: unknown[]): UnsupportedObject {
  return { kind: "encrypted module", name: qualifiedName(textOf(row[0]), textOf(row[1])) };
}
