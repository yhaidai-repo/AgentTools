using Microsoft.EntityFrameworkCore;
using PowerLoom.Infrastructure.Scheduling;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Vaults;

namespace PowerLoom.Features.Tasks.Schedules;

// One tick of a task schedule. An occurrence is recorded before its task is made and is never made twice (the ticker may publish it
// again while this message waits in the queue); the tick itself skips the occurrence while the schedule's previous task still waits, the
// same as a flow's schedule skips it while the previous scheduled execution runs.
public static class CreateScheduledTaskHandler
{
    public static async Task Handle(CreateScheduledTask message, TaskScheduling scheduling, ScheduleFireStore fires, PowerLoomDbContext db, ILogger<CreateScheduledTask> logger, CancellationToken cancellation)
    {
        var schedule = await db.TaskSchedules.SingleOrDefaultAsync(row => row.Id == message.ScheduleId, cancellation);

        if (schedule is null || !schedule.Enabled || !await db.VaultExistsAsync(schedule.Vault, cancellation))
        {
            logger.LogInformation("task-schedule {ScheduleId}: the schedule or its vault is inactive", message.ScheduleId);

            return;
        }

        if (!await TryClaimAsync(message, fires, cancellation))
        {
            logger.LogInformation("task-schedule {ScheduleId}: the run of {Occurrence:u} was made already", message.ScheduleId, message.Occurrence);

            return;
        }

        var result = await scheduling.TickAsync(schedule, cancellation);

        logger.LogInformation("task-schedule {ScheduleId} ({Name}): {Result}", schedule.Id, schedule.Name, result);
    }

    // A person's "Create now" has no occurrence and always goes on.
    private static async Task<bool> TryClaimAsync(CreateScheduledTask message, ScheduleFireStore fires, CancellationToken cancellation)
    {
        if (message.Occurrence is null)
        {
            return true;
        }

        var key = ScheduleKeys.LineOf(message.ScheduleId);
        var recorded = await fires.LastFiredAsync(cancellation);

        if (recorded.TryGetValue(key, out var last) && last >= message.Occurrence)
        {
            return false;
        }

        await fires.RecordAsync(key, message.Occurrence.Value, cancellation);

        return true;
    }
}
