using PowerLoom.Features.Cleanup;
using PowerLoom.Features.Cleanup.Models;
using PowerLoom.SqlIntegration.Features.LocalSql.Models;

namespace PowerLoom.SqlIntegration.Features.LocalSql.Cleaners;

// Automatic backups (kind auto: taken before a restore replaced a database) of the vault's local SQL Server containers
// past the buffer. The newest backup of each database stays whatever its kind, template and manual backups are never
// touched, and so are the containers and their volumes. The sandbox service lists and deletes; unset or silent, nothing
// happens until the next day.
public sealed class SqlBackupsCleaner(ISandboxSqlBackups sandbox) : IArtefactCleaner
{
    public const string StoreName = "sql-backups";

    public string Store => StoreName;

    public async Task<CleanerResult> CleanAsync(CleanupContext context, CancellationToken cancellation)
    {
        var cutoff = context.CutoffOf(context.Settings.SqlAutoBackupDays);

        if (cutoff is null)
            return CleanerResult.Off;

        if (!sandbox.IsConfigured)
            return CleanerResult.Skipped("the sandbox service isn't set (SANDBOX_URL, SANDBOX_TOKEN)");

        var instances = await sandbox.ListInstancesAsync(context.Vault, cancellation);

        if (instances is null)
            return CleanerResult.Skipped("the sandbox service didn't answer; tried again tomorrow");

        return await CleanInstancesAsync(context, OwnNames(context.Vault, instances), cutoff.Value, cancellation);
    }

    // The service filters by vault already; a row of another vault is never ours to clean.
    private static List<string> OwnNames(string vault, IEnumerable<SandboxSqlInstance?> instances) =>
        instances.OfType<SandboxSqlInstance>().Where(instance => instance.Vault == vault && !string.IsNullOrWhiteSpace(instance.Name)).Select(instance => instance.Name!).Distinct().ToList();

    private async Task<CleanerResult> CleanInstancesAsync(CleanupContext context, List<string> names, DateTimeOffset cutoff, CancellationToken cancellation)
    {
        var results = new List<List<CleanupAction>?>();

        foreach (var name in names)
            results.Add(await CleanInstanceAsync(context, name, cutoff, cancellation));

        var actions = results.OfType<List<CleanupAction>>().SelectMany(list => list).ToList();

        return new CleanerResult(actions, NoteOf(results.Count(result => result is null)));
    }

    private static string? NoteOf(int unanswered) => unanswered == 0 ? null : $"{unanswered} instance(s) didn't answer; tried again tomorrow";

    // Null when the service didn't list the instance's backups.
    private async Task<List<CleanupAction>?> CleanInstanceAsync(CleanupContext context, string name, DateTimeOffset cutoff, CancellationToken cancellation)
    {
        var backups = await sandbox.ListBackupsAsync(context.Vault, name, cancellation);

        if (backups is null)
            return null;

        var actions = new List<CleanupAction>();

        foreach (var backup in DueBackups(backups, cutoff))
            actions.Add(await RemoveAsync(context, name, backup, cancellation));

        return actions;
    }

    private static List<SandboxSqlBackup> DueBackups(IEnumerable<SandboxSqlBackup?> backups, DateTimeOffset cutoff)
    {
        var known = backups.OfType<SandboxSqlBackup>().Where(backup => backup.IsComplete).ToList();
        var newest = known.GroupBy(backup => backup.Database).Select(group => group.OrderByDescending(backup => backup.CreatedAt).First().Id).ToHashSet();

        return known.Where(backup => backup.IsAuto && backup.CreatedAt < cutoff && !newest.Contains(backup.Id)).OrderBy(backup => backup.CreatedAt).ToList();
    }

    private async Task<CleanupAction> RemoveAsync(CleanupContext context, string name, SandboxSqlBackup backup, CancellationToken cancellation)
    {
        var target = $"{name}/{backup.Database}/{backup.Id}";

        if (context.DryRun)
            return CleanupAction.Planned(StoreName, target, backup.SizeBytes, backup.CreatedAt);

        if (await sandbox.DeleteBackupAsync(context.Vault, name, backup.Id!, cancellation))
            return CleanupAction.Removed(StoreName, target, backup.SizeBytes, backup.CreatedAt);

        return CleanupAction.Failed(StoreName, target, backup.SizeBytes, "the sandbox service didn't remove it", backup.CreatedAt);
    }
}
