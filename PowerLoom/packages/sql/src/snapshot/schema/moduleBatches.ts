import type { SchemaModule } from "./models/SchemaModule";

// The two settings apply to the batch that creates the module, so they come in a batch of their own before it. The
// definition is sys.sql_modules' text as it was written.
export function moduleBatches(module: SchemaModule): string[] {
  const settings = `SET QUOTED_IDENTIFIER ${onOff(module.quotedIdentifier)}\nSET ANSI_NULLS ${onOff(module.ansiNulls)}`;

  return [settings, module.definition];
}

function onOff(value: boolean): string {
  return value ? "ON" : "OFF";
}
