using PowerLoom.Contracts;
using PowerLoom.Features.Tasks.Schedules.Models;
using PowerLoom.Infrastructure.Scheduling;

namespace PowerLoom.Features.Tasks.Schedules;

// What a task schedule must be to be saved: a cron of five fields, and one that ticks no more often than a flow's Schedule trigger may. A
// schedule saved before the limit keeps ticking; it is only checked when a save switches it on or changes its cron, so it can always be
// switched off. The cron is read in the vault's zone, so there is no zone to check.
public static class TaskScheduleRules
{
    public static Problem? ProblemOf(ScheduleInput input, SavedScheduleTiming? saved)
    {
        var cron = input.Cron.Trim();

        if (!CronDue.IsValid(cron))
            return Problem.Invalid($"\"{input.Cron}\" isn't a cron expression (five fields, e.g. 0 */6 * * *).");

        return SpacingProblemOf(cron, input, saved);
    }

    private static Problem? SpacingProblemOf(string cron, ScheduleInput input, SavedScheduleTiming? saved)
    {
        return CronSpacing.MustBeChecked(input.Enabled, saved?.Enabled ?? false, IsTimingChanged(cron, saved)) ? CronSpacing.ProblemOf(cron) : null;
    }

    private static bool IsTimingChanged(string cron, SavedScheduleTiming? saved) => saved is null || cron != saved.Cron;
}
