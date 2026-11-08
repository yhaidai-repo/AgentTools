import type { SchemaFingerprint } from "@powerloom/sql";

// What an export leaves beside its folders: where the newest export is and the schema it saw.
export interface LatestExport {
  folder: string;
  createdAt: string;
  schemaFingerprint: SchemaFingerprint;
}
