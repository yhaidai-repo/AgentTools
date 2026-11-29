using System.Text.Json;
using PowerLoom.Domain.Pbis;
using PowerLoom.Domain.Tasks.Models;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;
using PowerLoom.Persistence.Enums;
using PowerLoom.Persistence.Items;

namespace PowerLoom.Domain.Tasks;

// How the agent-runner ends the task of a run that was in progress (PowerLoom's endTask): done; back to open for a provider's
// limit without an attempt counted; blocked with the reason on the task and the PBI page (Re-run clears it); or one more attempt
// counted, back to open or, once `maxFailures` is reached, blocked with the last error (user, 2026-10-21: a blocked task says why).
// A task no longer in progress is left alone, so a repeated call writes nothing twice.
public static class TaskEnding
{
    public const string Actor = "agent-runner";

    // The task's row is locked until the end is written, history and released dependents included. A task that is no longer in
    // progress, or whose later run was handed out again, is left alone (`Applied` false); null when the task doesn't exist.
    public static async Task<TaskEnded?> EndAsync(PowerLoomDbContext db, string taskId, TaskEndKind kind, string? reason, int maxFailures, long? runId, CancellationToken cancellation)
    {
        await using var transaction = await db.Database.BeginTransactionAsync(cancellation);
        var task = await TaskLocks.LockAsync(db, taskId, cancellation);

        if (task is null)
            return null;

        if (task.Status != ItemStatus.InProgress || !await TaskLocks.IsLatestRunAsync(db, taskId, runId, cancellation))
            return new TaskEnded(false, task.Status, []);

        var ended = await ApplyAsync(db, task, kind, reason, maxFailures, runId, cancellation);

        await transaction.CommitAsync(cancellation);

        return ended;
    }

    private static async Task<TaskEnded> ApplyAsync(PowerLoomDbContext db, LocalItem task, TaskEndKind kind, string? reason, int maxFailures, long? runId, CancellationToken cancellation)
    {
        var released = kind switch
        {
            TaskEndKind.Done => await FinishAsync(db, task, Actor, runId, cancellation),
            TaskEndKind.Released => await ReleaseAsync(db, task, reason!, cancellation),
            TaskEndKind.Blocked => await BlockAsync(db, task, reason!, Actor, runId, cancellation),
            _ => await CountFailureAsync(db, task, reason!, maxFailures, runId, cancellation),
        };

        return new TaskEnded(true, task.Status, released);
    }

    // Everything a finished task brings, also when a person accepts its partial result (PartialResultAnswers).
    public static async Task<List<string>> FinishAsync(PowerLoomDbContext db, LocalItem task, string actor, long? runId, CancellationToken cancellation)
    {
        await ItemStatusChange.SetAsync(db, task, ItemStatus.Done, actor, runId, cancellation);

        if (IsStandalone(task) && await PersonTasks.IsFromPersonAsync(db, task, cancellation))
            await TimeSpentQuestion.AskAsync(db, TimeSpentSubject.OfTask(task), cancellation);

        return await TaskDependents.ReleaseAsync(db, task.Id, actor, runId, cancellation);
    }

    // A flow's task is asked about when its execution ends; a PBI's or a parent's task is part of that work (assumption).
    private static bool IsStandalone(LocalItem task)
    {
        return AgentStages.IsAgentTask(task.Assignee) && task.FlowExecutionId is null && task.PbiId is null && task.ParentId is null;
    }

    private static async Task<List<string>> ReleaseAsync(PowerLoomDbContext db, LocalItem task, string reason, CancellationToken cancellation)
    {
        task.HeldBy = JsonSerializer.Serialize(new[] { reason });
        await ItemStatusChange.SetAsync(db, task, ItemStatus.Open, Actor, null, cancellation);

        return [];
    }

    // Also when a person closes the question about a partial result without a choice (PartialResultAnswers).
    public static async Task<List<string>> BlockAsync(PowerLoomDbContext db, LocalItem task, string reason, string actor, long? runId, CancellationToken cancellation)
    {
        task.HeldBy = JsonSerializer.Serialize(new[] { reason });
        await ItemStatusChange.SetAsync(db, task, ItemStatus.Blocked, actor, runId, cancellation);

        return [];
    }

    private static async Task<List<string>> CountFailureAsync(PowerLoomDbContext db, LocalItem task, string error, int maxFailures, long? runId, CancellationToken cancellation)
    {
        task.Attempts++;

        if (task.Attempts >= maxFailures)
            return await BlockAsync(db, task, $"Failed {task.Attempts} times; the last error: {error}", Actor, runId, cancellation);

        await ItemStatusChange.SetAsync(db, task, ItemStatus.Open, Actor, runId, cancellation);

        return [];
    }
}
