import { qualifiedName } from "./qualifiedName";
import { quoteName } from "./quoteName";

// A disabled constraint is added without checking the rows it already covers (the source may hold rows that break it)
// and is disabled again by disableConstraintStatement, as it is in the source.
export function addConstraintHead(schema: string, table: string, name: string, disabled: boolean): string {
  return `ALTER TABLE ${qualifiedName(schema, table)} ${disabled ? "WITH NOCHECK" : "WITH CHECK"} ADD CONSTRAINT ${quoteName(name)}`;
}
