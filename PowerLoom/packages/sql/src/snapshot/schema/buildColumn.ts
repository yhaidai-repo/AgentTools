import { flagOf } from "./flagOf";
import { numberOf } from "./numberOf";
import { optionalTextOf } from "./optionalTextOf";
import { textOf } from "./textOf";
import type { ColumnDefault } from "./models/ColumnDefault";
import type { ColumnIdentity } from "./models/ColumnIdentity";
import type { ComputedColumn } from "./models/ComputedColumn";
import type { SchemaColumn } from "./models/SchemaColumn";

// One row of COLUMN_DEFINITIONS_SQL.
export function buildColumn(row: unknown[]): SchemaColumn {
  const userDefined = flagOf(row[4]);

  return {
    name: textOf(row[2]),
    typeName: userDefined ? textOf(row[5] ?? row[3]) : textOf(row[3]),
    userDefinedType: userDefined ? textOf(row[3]) : null,
    maxLength: numberOf(row[6]),
    precision: numberOf(row[7]),
    scale: numberOf(row[8]),
    nullable: flagOf(row[9]),
    identity: identityOf(row),
    computed: computedOf(row),
    collation: optionalTextOf(row[16]),
    defaultConstraint: defaultOf(row),
  };
}

function identityOf(row: unknown[]): ColumnIdentity | null {
  if (!flagOf(row[10])) {
    return null;
  }

  return { seed: textOf(row[11]), increment: textOf(row[12]) };
}

function computedOf(row: unknown[]): ComputedColumn | null {
  if (!flagOf(row[13])) {
    return null;
  }

  return { expression: textOf(row[14]), persisted: flagOf(row[15]) };
}

function defaultOf(row: unknown[]): ColumnDefault | null {
  if (row[17] === null || row[17] === undefined) {
    return null;
  }

  return { constraint: textOf(row[17]), definition: textOf(row[18]) };
}
