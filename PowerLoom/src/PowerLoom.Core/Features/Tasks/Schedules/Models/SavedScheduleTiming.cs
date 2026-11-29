namespace PowerLoom.Features.Tasks.Schedules.Models;

// When a saved task schedule ticks and whether it does: all a save needs of the row it replaces.
public sealed record SavedScheduleTiming(string Cron, string? TimeZone, bool Enabled);
