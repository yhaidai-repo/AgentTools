using PowerLoom.Features.Cleanup.Models;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Settings;

namespace PowerLoom.Features.Cleanup;

// Configuration → Sync → Log retention: one value for the whole PowerLoom, read at each cleanup so a change counts
// without a restart. Nothing saved: the environment default (the same variables the Configuration app shows), else the
// built-in 90 and 365 days.
public sealed class LogRetentionStore(PowerLoomDbContext db, IConfiguration configuration)
{
    public const string SettingsKey = "operations";
    private const int ToolCallDefaultDays = 90;
    private const int DataAccessDefaultDays = 365;
    private const int UnattributedRunEventDefaultDays = 90;
    private const int DeadLetterDefaultDays = 30;

    public async Task<LogRetention> ReadAsync(CancellationToken cancellation)
    {
        var saved = await GlobalSettings.ReadAsync<SavedLogRetention>(db, SettingsKey, cancellation) ?? new SavedLogRetention();

        return new LogRetention(
            saved.ToolCallRetentionDays ?? DaysOf(configuration["TOOL_CALL_RETENTION_DAYS"], ToolCallDefaultDays),
            saved.DataAccessRetentionDays ?? DaysOf(configuration["DATA_ACCESS_RETENTION_DAYS"], DataAccessDefaultDays),
            saved.UnattributedRunEventDays ?? UnattributedRunEventDefaultDays,
            saved.DeadLetterRetentionDays ?? DeadLetterDefaultDays);
    }

    // An environment value that is not a whole number of at least 1 is the built-in default.
    private static int DaysOf(string? value, int fallback) => int.TryParse(value?.Trim(), out var days) && days >= 1 ? days : fallback;
}
