namespace PowerLoom.Common.Extensions;

public static class DateTimeExtensions
{
    public static bool IsWholeUtcMinute(this DateTime at) => at.Kind == DateTimeKind.Utc && at.Ticks % TimeSpan.TicksPerMinute == 0;
}
