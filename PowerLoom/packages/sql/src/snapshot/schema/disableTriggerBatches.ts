import { qualifiedName } from "./qualifiedName";
import type { SchemaModule } from "./models/SchemaModule";

export function disableTriggerBatches(modules: SchemaModule[]): string[] {
  return modules.filter(isDisabledTrigger).map((trigger) => `DISABLE TRIGGER ${qualifiedName(trigger.schema, trigger.name)} ON ${qualifiedName(trigger.parentSchema ?? "", trigger.parentName ?? "")}`);
}

function isDisabledTrigger(module: SchemaModule): boolean {
  return module.type === "TR" && module.disabled && module.parentName !== null;
}
