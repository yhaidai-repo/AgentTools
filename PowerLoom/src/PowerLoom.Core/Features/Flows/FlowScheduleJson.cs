using System.Text.Json;
using PowerLoom.Contracts;
using PowerLoom.Features.Flows.Models;
using PowerLoom.Infrastructure.Scheduling;

namespace PowerLoom.Features.Flows;

// A Schedule flow's setting as `flow.schedule` keeps it (JSON, camelCase), and the rules a saved schedule must meet.
public static class FlowScheduleJson
{
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    public static FlowSchedule? Parse(string? stored)
    {
        var row = ParseStored(stored);

        return row is null ? null : new FlowSchedule(row.Cron);
    }

    // When the schedule was saved; null for a row from before the field.
    public static DateTime? SavedAtOf(string? stored) => ParseStored(stored)?.SavedAt;

    // The row to store: the schedule saved just now, or, when it is the one already stored, with the time it had.
    public static string? Stamped(FlowSchedule? schedule, string? before, DateTime now)
    {
        if (schedule is null)
        {
            return null;
        }

        var savedAt = schedule == Parse(before) ? SavedAtOf(before) : null;

        return JsonSerializer.Serialize(new StoredFlowSchedule(schedule.Cron, savedAt ?? now), Json);
    }

    public static FlowSchedule Normalised(FlowSchedule schedule) => new((schedule.Cron ?? "").Trim());

    private static StoredFlowSchedule? ParseStored(string? stored)
    {
        return string.IsNullOrWhiteSpace(stored) ? null : JsonSerializer.Deserialize<StoredFlowSchedule>(stored, Json);
    }

    // A Schedule flow needs a cron of five fields that doesn't fire more often than every 15 minutes (it is read in its vault's Work hours
    // zone, so there is no zone to check); any other trigger has no schedule. The 15 minutes are checked when a flow starts to run on a schedule or changes its cron (`saved`:
    // what it has), not when it is saved as it is, so a flow from before the limit can still be saved.
    public static Problem? ProblemOf(string? trigger, FlowSchedule? schedule, FlowSchedule? saved = null)
    {
        if (trigger != FlowTriggers.Schedule)
        {
            return null;
        }

        if (schedule is null)
        {
            return Problem.Invalid("A Schedule flow needs a schedule: a cron (five fields, e.g. 0 9 * * 1-5).");
        }

        return CronProblemOf(schedule, saved);
    }

    private static Problem? CronProblemOf(FlowSchedule schedule, FlowSchedule? saved)
    {
        if (!CronDue.IsValid(schedule.Cron))
        {
            return Problem.Invalid($"\"{schedule.Cron}\" isn't a cron expression (five fields, e.g. 0 9 * * 1-5).");
        }

        return CronSpacing.MustBeChecked(true, saved is not null, saved != schedule) ? CronSpacing.ProblemOf(schedule.Cron) : null;
    }
}
