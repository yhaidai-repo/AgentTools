import { addConstraintHead } from "./addConstraintHead";
import { disableConstraintStatement } from "./disableConstraintStatement";
import type { SchemaCheck } from "./models/SchemaCheck";

export function checkBatch(check: SchemaCheck): string {
  const head = addConstraintHead(check.schema, check.table, check.name, check.disabled);

  return `${head} CHECK ${check.definition}${disableConstraintStatement(check.schema, check.table, check.name, check.disabled)}`;
}
