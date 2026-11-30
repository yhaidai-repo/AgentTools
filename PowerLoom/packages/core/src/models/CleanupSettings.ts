// The artefact cleanup's buffers (PowerLoom's CleanupSettings): days per store, 0 = off; dryRun reports without deleting.
export interface CleanupSettings {
  dryRun: boolean;
  closedPbiDays: number;
  trashDays: number;
  runEventDays: number;
  failedRunEventDays: number;
  browserArtefactDays: number;
  failedRunBrowserArtefactDays: number;
  sqlSnapshotDays: number;
  sqlAutoBackupDays: number;
  // Past this much storage (MB) the cleanup starts without waiting for the daily cleanup; 0 = no limit.
  storageLimitMb: number;
}
