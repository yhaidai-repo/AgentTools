namespace PowerLoom.Features.Cleanup;

// Retention per artefact store, in days; 0 switches a store's cleanup off. The defaults are the buffers decided
// 2026-10-21 (the vault's powerloom-artefact-cleanup note). DryRun on: the job reports what would go and deletes nothing.
public sealed class CleanupSettings
{
    public bool DryRun { get; set; } = true;

    // A closed or done PBI's backlog folder (notes, tasks, attachments; the user's `## Notes` are saved first).
    public int ClosedPbiDays { get; set; } = 30;

    // Files the vault review and this job moved into a `.trash/` folder.
    public int TrashDays { get; set; } = 90;

    // Unusable import files set aside in a `failed/` folder.
    public int FailedImportDays { get; set; } = 30;

    // The per-tool trace of a successful run (`agent_usage.run_event`); tokens and cost stay.
    public int RunEventDays { get; set; } = 90;

    // The same trace of a failed, blocked or aborted run, and of one that never recorded its end: kept longer, it is what
    // you read to see why a run failed. 0 keeps it for good; a run event no vault owns is the global log retention's.
    public int FailedRunEventDays { get; set; } = 180;

    // A run's browser recordings on the PC (DevHub); a run with a failed case or a reported bug keeps them longer.
    public int BrowserArtefactDays { get; set; } = 14;

    public int FailedRunBrowserArtefactDays { get; set; } = 60;

    // Export folders in the vault's `.sql-snapshots/<name>/` (database snapshots agents exported); the newest export
    // of every name stays, and so does the one `latest.json` names.
    public int SqlSnapshotDays { get; set; } = 30;

    // Automatic backups of the vault's local SQL Server containers (the sandbox service takes them before a restore);
    // the newest backup of each database stays. Containers and volumes are never removed.
    public int SqlAutoBackupDays { get; set; } = 30;

    // Received problem reports that are settled (answered, dismissed or refused), with their files; one waiting stays.
    public int ReceivedReportDays { get; set; } = 90;

    // Past this much storage in the stores above (MB), the cleanup starts without waiting for 03:00; 0 = no limit.
    public int StorageLimitMb { get; set; }
}
