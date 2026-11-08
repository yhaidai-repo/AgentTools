namespace PowerLoom.SqlIntegration.Features.LocalSql.Models;

// One row of the sandbox service's GET /sql-local/{vault}/{name}/backups: a backup of one database. Kind is template
// (the load's), manual (asked for) or auto (taken before a restore replaced a database). A row the cleanup can't place
// (no id, database or date) is never touched.
public sealed record SandboxSqlBackup(string? Id, string? Label, string? Kind, string? Database, DateTimeOffset? CreatedAt, long SizeBytes)
{
    public const string AutoKind = "auto";

    public bool IsComplete => !string.IsNullOrWhiteSpace(Id) && !string.IsNullOrWhiteSpace(Database) && CreatedAt is not null;

    public bool IsAuto => string.Equals(Kind, AutoKind, StringComparison.OrdinalIgnoreCase);
}
