using PowerLoom.Contracts;

namespace PowerLoom.Infrastructure.Scheduling;

// Every run of a flow or a task schedule is a paid one: a saved schedule may not fire more often than this (Custom crons included).
// The limit is checked when a schedule starts to tick or ticks differently, not when it is switched off or saved as it is, so a schedule
// from before the limit keeps running and can still be switched off.
public static class CronSpacing
{
    public static readonly TimeSpan MinimumGap = TimeSpan.FromMinutes(15);

    public static bool MustBeChecked(bool isOn, bool wasOn, bool isTimingChanged) => isOn && (!wasOn || isTimingChanged);

    public static Problem? ProblemOf(string cron)
    {
        return CronDue.FiresMoreOftenThan(cron, MinimumGap, DateTimeOffset.UtcNow) ? Problem.Invalid($"\"{cron}\" runs more often than every {MinimumGap.TotalMinutes} minutes; every run is a paid one, so pick a slower schedule.") : null;
    }
}
