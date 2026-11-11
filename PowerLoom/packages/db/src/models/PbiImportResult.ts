// What a PBI import did with one PBI: synced and raised as `ado.newPbi` for the flows (an older import said "prepared": it queued a Prepare),
// only synced (also when its event was recorded before), left alone (already in the pipeline, deleted in PowerLoom, or refused because
// it's already started in ADO), or failed with the reason.
export interface PbiImportResult {
  adoId: number;
  outcome: "prepared" | "raised" | "synced" | "in-pipeline" | "deleted" | "refused" | "failed";
  detail?: string;
}
