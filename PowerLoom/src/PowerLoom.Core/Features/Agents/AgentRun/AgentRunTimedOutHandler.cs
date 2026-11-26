using Microsoft.EntityFrameworkCore;
using PowerLoom.Persistence;
using Wolverine;

namespace PowerLoom.Features.Agents.AgentRun;

// Every start schedules one timeout, and most come due after their run has ended. Only the open run's own timeout goes on to the
// saga: a stale one never loads or writes the saga's row, so a burst of them can't clash on its version.
public static class AgentRunTimedOutHandler
{
    private const string AttemptSql = $$"""
        SELECT body->>'Attempt' AS "Value" FROM {{WolverineTables.Schema}}.{{WolverineTables.AgentRunSagaTable}} WHERE id = {0}
        """;

    public static async Task<OutgoingMessages> Handle(AgentRunTimedOut message, PowerLoomDbContext db, ILogger<AgentRunTimedOut> logger, CancellationToken cancellation)
    {
        var openAttempt = await OpenAttemptAsync(db, message.TaskId, cancellation);

        if (openAttempt == message.Attempt)
        {
            return [new AgentRunTimeoutDue(message.TaskId, message.Attempt)];
        }

        LogDropped(message, openAttempt, logger);

        return [];
    }

    // A timeout after its run ended is the normal case; one beside a newer open run means the task was started again meanwhile.
    private static void LogDropped(AgentRunTimedOut message, Guid? openAttempt, ILogger logger)
    {
        if (openAttempt is null)
        {
            logger.LogInformation("run {Task}: timeout of attempt {Attempt} dropped; no run is open", message.TaskId, message.Attempt);

            return;
        }

        logger.LogWarning("run {Task}: timeout of attempt {Attempt} dropped; the open run is attempt {OpenAttempt}", message.TaskId, message.Attempt, openAttempt);
    }

    private static async Task<Guid?> OpenAttemptAsync(PowerLoomDbContext db, string taskId, CancellationToken cancellation)
    {
        var stored = await db.Database.SqlQueryRaw<string?>(AttemptSql, taskId).SingleOrDefaultAsync(cancellation);

        return Guid.TryParse(stored, out var attempt) ? attempt : null;
    }
}
