namespace PowerLoom.SqlIntegration.Features.LocalSql.Models;

// One export folder `.sql-snapshots/<name>/<stamp>/` of a vault; `At` is the UTC moment its folder name stamps.
public sealed record SnapshotExport(string Name, string Stamp, string Path, DateTimeOffset At);
