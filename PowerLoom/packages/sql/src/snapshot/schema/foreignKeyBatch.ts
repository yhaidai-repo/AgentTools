import { addConstraintHead } from "./addConstraintHead";
import { disableConstraintStatement } from "./disableConstraintStatement";
import { qualifiedName } from "./qualifiedName";
import { quoteName } from "./quoteName";
import type { SchemaForeignKey } from "./models/SchemaForeignKey";

const ACTIONS = ["NO ACTION", "CASCADE", "SET NULL", "SET DEFAULT"];

export function foreignKeyBatch(key: SchemaForeignKey): string {
  const childColumns = key.columns.map((column) => quoteName(column.child)).join(", ");
  const parentColumns = key.columns.map((column) => quoteName(column.parent)).join(", ");
  const head = addConstraintHead(key.schema, key.table, key.name, key.disabled);

  return `${head}\n  FOREIGN KEY (${childColumns}) REFERENCES ${qualifiedName(key.parentSchema, key.parentTable)} (${parentColumns})${actionClauses(key)}${disableConstraintStatement(key.schema, key.table, key.name, key.disabled)}`;
}

function actionClauses(key: SchemaForeignKey): string {
  const onDelete = key.deleteAction === 0 ? "" : `\n  ON DELETE ${ACTIONS[key.deleteAction]}`;
  const onUpdate = key.updateAction === 0 ? "" : `\n  ON UPDATE ${ACTIONS[key.updateAction]}`;

  return `${onDelete}${onUpdate}`;
}
