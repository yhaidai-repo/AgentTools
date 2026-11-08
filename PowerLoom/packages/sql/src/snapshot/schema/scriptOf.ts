// CREATE PROCEDURE, FUNCTION, VIEW, TRIGGER and SCHEMA must be the only statement of their batch, and a SET applies to the
// batches after it, so every object gets a batch and a GO line.
export function scriptOf(batches: string[]): string {
  return batches.map((batch) => `${batch}\nGO\n`).join("\n");
}
