import { checkBatch } from "./checkBatch";
import { disableTriggerBatches } from "./disableTriggerBatches";
import { foreignKeyBatch } from "./foreignKeyBatch";
import { indexBatch } from "./indexBatch";
import { isGeneratedIndex } from "./isGeneratedIndex";
import { moduleBatchesOfTypes } from "./moduleBatchesOfTypes";
import { scriptOf } from "./scriptOf";
import { SESSION_DEFAULTS } from "./sessionDefaults";
import type { SchemaCatalog } from "./models/SchemaCatalog";

// Indexes come before foreign keys because a key refers to a unique index; triggers come last and the disabled ones are
// switched off after every trigger exists. Views and inline functions keep the source's creation order.
export function postDataScript(catalog: SchemaCatalog): string {
  return scriptOf([
    SESSION_DEFAULTS,
    ...catalog.indexes.filter(isGeneratedIndex).map(indexBatch),
    ...catalog.foreignKeys.map(foreignKeyBatch),
    ...catalog.checks.map(checkBatch),
    ...moduleBatchesOfTypes(catalog.modules, ["V", "IF"]),
    ...moduleBatchesOfTypes(catalog.modules, ["P"]),
    ...moduleBatchesOfTypes(catalog.modules, ["TR"]),
    ...disableTriggerBatches(catalog.modules),
  ]);
}
