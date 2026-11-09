// What a PBI import did with one PBI: synced and prepared (or raised for the flows when Flow handles the ADO sync), only synced, left alone (already in the pipeline, deleted in
// PowerLoom, or refused because it's already started in ADO), or failed with the reason.
export interface PbiImportResult {
  adoId: number;
  outcome: "prepared" | "raised" | "synced" | "in-pipeline" | "deleted" | "refused" | "failed";
  detail?: string;
}
