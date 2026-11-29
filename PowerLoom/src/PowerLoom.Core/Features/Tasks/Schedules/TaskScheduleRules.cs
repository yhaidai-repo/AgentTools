using PowerLoom.Contracts;
using PowerLoom.Features.Tasks.Schedules.Models;
using PowerLoom.Infrastructure.Scheduling;

namespace PowerLoom.Features.Tasks.Schedules;

// What a task schedule must be to be saved: a cron of five fields in a time zone the server knows, and one that ticks no more often than
// a flow's Schedule trigger may. A schedule saved before the limit keeps ticking; it is only checked when a save switches it on or
// changes its cron or zone, so it can always be switched off.
public static class TaskScheduleRules
{
    private const string Utc = "UTC";

    public static Problem? ProblemOf(ScheduleInput input, SavedScheduleTiming? saved)
    {
        var cron = input.Cron.Trim();

        if (!CronDue.IsValid(cron))
            return Problem.Invalid($"\"{input.Cron}\" isn't a cron expression (five fields, e.g. 0 */6 * * *).");

        return TimeZoneProblemOf(cron, input.TimeZone) ?? SpacingProblemOf(cron, input, saved);
    }

    private static Problem? TimeZoneProblemOf(string cron, string? timeZone)
    {
        return string.IsNullOrWhiteSpace(timeZone) || CronDue.IsValid(cron, timeZone.Trim()) ? null : Problem.Invalid($"\"{timeZone}\" isn't a time zone (an IANA id, e.g. Europe/Kyiv).");
    }

    private static Problem? SpacingProblemOf(string cron, ScheduleInput input, SavedScheduleTiming? saved)
    {
        return CronSpacing.MustBeChecked(input.Enabled, saved?.Enabled ?? false, IsTimingChanged(cron, input, saved)) ? CronSpacing.ProblemOf(cron) : null;
    }

    // A save without a zone keeps the saved one, and no zone is UTC.
    private static bool IsTimingChanged(string cron, ScheduleInput input, SavedScheduleTiming? saved)
    {
        if (saved is null)
            return true;

        var zone = string.IsNullOrWhiteSpace(input.TimeZone) ? saved.TimeZone : input.TimeZone.Trim();

        return cron != saved.Cron || !string.Equals(zone ?? Utc, saved.TimeZone ?? Utc, StringComparison.OrdinalIgnoreCase);
    }
}
