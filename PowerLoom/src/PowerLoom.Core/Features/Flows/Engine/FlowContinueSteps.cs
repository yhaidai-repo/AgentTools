using Microsoft.EntityFrameworkCore;
using PowerLoom.Contracts;
using PowerLoom.Domain.Pbis;
using PowerLoom.Domain.Tasks;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;
using PowerLoom.Persistence.Enums;

namespace PowerLoom.Features.Flows.Engine;

// Which steps Continue reopens on a running execution (user decision 2026-11-30): the steps whose task is blocked (a run stopped by
// hand, aborted or ended with a partial result), exactly as TaskRerun reopens them, so the next run keeps what the last one kept.
// Refused while a run is in progress, and a step that waits for a person's open item (a question, a task, an approval) is left to
// that item: reopening it would only hold it again. FlowRerunSteps picks the steps of an execution that has ended.
public static class FlowContinueSteps
{
    public static async Task<Outcome<List<LocalItem>>> BlockedOfAsync(PowerLoomDbContext db, string executionId, FlowExecutionTasks tasks, CancellationToken cancellation)
    {
        var running = tasks.All.FirstOrDefault(FlowRunStops.IsRunning);

        if (running is not null)
            return Failure(Problem.Conflict($"A run of {executionId} is in progress ({running.Id}): continue it when the run has ended, or stop it first."));

        var blocked = tasks.ByNode.Values.Where(task => task.Status == ItemStatus.Blocked && TaskRerun.IsRerunnable(task)).ToList();
        var waiting = await WaitingForPersonAsync(db, blocked, cancellation);

        if (blocked.Count == waiting.Count)
            return Failure(NothingToContinue(executionId, waiting));

        return Outcome<List<LocalItem>>.Success(blocked.Where(task => !waiting.ContainsKey(task.Id)).ToList());
    }

    // A blocked task by its first open item that is a person's (a task can hold its stop's dependencies, a budget stop's questions).
    private static async Task<Dictionary<string, string>> WaitingForPersonAsync(PowerLoomDbContext db, List<LocalItem> blocked, CancellationToken cancellation)
    {
        var waiting = new Dictionary<string, string>();

        foreach (var task in blocked)
        {
            var itemId = await FirstOpenPersonItemAsync(db, task, cancellation);

            if (itemId is not null)
                waiting[task.Id] = itemId;
        }

        return waiting;
    }

    private static async Task<string?> FirstOpenPersonItemAsync(PowerLoomDbContext db, LocalItem task, CancellationToken cancellation)
    {
        var open = await TaskDependencies.OpenDependenciesAsync(db, task, cancellation);
        var assignees = await db.LocalItems.AsNoTracking().Where(item => open.Contains(item.Id)).Select(item => new { item.Id, item.Assignee }).ToListAsync(cancellation);

        return assignees.Where(item => !AgentStages.IsAgentTask(item.Assignee)).Select(item => item.Id).OrderBy(id => id, StringComparer.Ordinal).FirstOrDefault();
    }

    private static Problem NothingToContinue(string executionId, Dictionary<string, string> waiting)
    {
        if (waiting.Count == 0)
            return Problem.Conflict($"{executionId} is running and none of its steps is stopped: there is nothing to continue.");

        var (taskId, itemId) = waiting.First();

        return Problem.Conflict($"{taskId} waits for {itemId}: answer or close it first. {executionId} has no other stopped step to continue.");
    }

    private static Outcome<List<LocalItem>> Failure(Problem problem) => Outcome<List<LocalItem>>.Failure(problem);
}
