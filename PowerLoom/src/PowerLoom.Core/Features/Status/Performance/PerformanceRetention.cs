namespace PowerLoom.Features.Status.Performance;

// How long the performance history is kept and shown: PERFORMANCE_RETENTION_HOURS, 1–168 (a week bounds the table at
// about 90k rows), 24 when unset or out of range.
public sealed class PerformanceRetention(int hours)
{
    public const string Setting = "PERFORMANCE_RETENTION_HOURS";
    public const int DefaultHours = 24;
    public const int MaxHours = 168;

    public static readonly PerformanceRetention Default = new(DefaultHours);

    public int Hours { get; } = hours;

    public static PerformanceRetention From(IConfiguration configuration)
    {
        var isInRange = int.TryParse(configuration[Setting]?.Trim(), out var hours) && hours is >= 1 and <= MaxHours;

        return isInRange ? new PerformanceRetention(hours) : Default;
    }
}
