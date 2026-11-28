namespace PowerLoom.Features.Cleanup.Models;

public sealed record SaveCleanupSettingsRequest(bool DryRun, int ClosedPbiDays, int TrashDays, int FailedImportDays, int RunEventDays, int BrowserArtefactDays, int FailedRunBrowserArtefactDays, int SqlSnapshotDays, int SqlAutoBackupDays, int FailedRunEventDays, int StorageLimitMb = 0, int ReceivedReportDays = 90);
