namespace PowerLoom.Infrastructure.ErrorLog.Models;

// A warning or error the backend logged, waiting to be written to the error log.
// `RunId` and `Vault` are what the log call named (a `{RunId}` or `{Vault}` argument), so the log tool can filter by them.
public sealed record PendingLogEntry(string Level, string Message, long? RunId = null, string? Vault = null);
