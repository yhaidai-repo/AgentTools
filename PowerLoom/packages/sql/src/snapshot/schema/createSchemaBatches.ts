import { quoteName } from "./quoteName";

export function createSchemaBatches(schemas: string[]): string[] {
  return schemas.map((schema) => `CREATE SCHEMA ${quoteName(schema)}`);
}
