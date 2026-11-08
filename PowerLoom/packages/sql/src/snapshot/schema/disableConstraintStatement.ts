import { qualifiedName } from "./qualifiedName";
import { quoteName } from "./quoteName";

export function disableConstraintStatement(schema: string, table: string, name: string, disabled: boolean): string {
  return disabled ? `\nALTER TABLE ${qualifiedName(schema, table)} NOCHECK CONSTRAINT ${quoteName(name)}` : "";
}
