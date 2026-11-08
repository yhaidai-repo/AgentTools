using PowerLoom.SqlIntegration.Features.LocalSql.Models;

namespace PowerLoom.SqlIntegration.Features.LocalSql.Cleaners;

// The sandbox service's local SQL containers and their backups (docs/local-sql-provisioning.md), as far as the cleanup
// needs them. Null answers mean the service didn't answer or its answer was unreadable: the cleanup tries again the
// next day.
public interface ISandboxSqlBackups
{
    // False while Sandbox__Url / Sandbox__Token aren't set: there is no sandbox service to ask.
    bool IsConfigured { get; }

    Task<IReadOnlyList<SandboxSqlInstance?>?> ListInstancesAsync(string vault, CancellationToken cancellation);

    Task<IReadOnlyList<SandboxSqlBackup?>?> ListBackupsAsync(string vault, string instance, CancellationToken cancellation);

    // True when the service removed the backup (204).
    Task<bool> DeleteBackupAsync(string vault, string instance, string id, CancellationToken cancellation);
}
