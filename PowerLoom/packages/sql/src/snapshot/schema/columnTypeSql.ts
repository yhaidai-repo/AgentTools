import type { SchemaColumn } from "./models/SchemaColumn";

const BYTE_LENGTH_TYPES = new Set(["char", "varchar", "binary", "varbinary"]);
const CHARACTER_LENGTH_TYPES = new Set(["nchar", "nvarchar"]);
const PRECISION_TYPES = new Set(["decimal", "numeric"]);
const SCALE_TYPES = new Set(["datetime2", "datetimeoffset", "time"]);

export function columnTypeSql(column: SchemaColumn): string {
  const name = column.typeName;

  if (BYTE_LENGTH_TYPES.has(name)) {
    return `${name}(${lengthOf(column.maxLength, 1)})`;
  }

  if (CHARACTER_LENGTH_TYPES.has(name)) {
    return `${name}(${lengthOf(column.maxLength, 2)})`;
  }

  if (PRECISION_TYPES.has(name)) {
    return `${name}(${column.precision}, ${column.scale})`;
  }

  if (SCALE_TYPES.has(name)) {
    return `${name}(${column.scale})`;
  }

  return name;
}

// sys.columns.max_length is in bytes and -1 stands for max.
function lengthOf(bytes: number, bytesPerCharacter: number): string {
  return bytes === -1 ? "max" : String(bytes / bytesPerCharacter);
}
