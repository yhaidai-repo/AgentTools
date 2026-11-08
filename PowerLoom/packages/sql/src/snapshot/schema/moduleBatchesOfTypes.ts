import { moduleBatches } from "./moduleBatches";
import type { SchemaModule } from "./models/SchemaModule";

export function moduleBatchesOfTypes(modules: SchemaModule[], types: string[]): string[] {
  return modules.filter((module) => types.includes(module.type)).flatMap(moduleBatches);
}
