using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;
using PowerLoom.Common.Extensions;
using PowerLoom.Contracts;
using PowerLoom.Domain.Pbis;
using PowerLoom.Features.Flows.Models;
using PowerLoom.Features.Tasks.StopTask;
using PowerLoom.Features.Tasks.StopTask.Models;
using PowerLoom.Infrastructure.Runner;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;
using PowerLoom.Persistence.Enums;
using System.Diagnostics;

namespace PowerLoom.Features.Flows.Engine;

// What a Cancel does to the runs still working for an execution (user decision 2026-11-29): every agent task of the execution in
// progress (the entry agent's, a Coordinator's, its workers'; a run's live agent sessions end with the run that started them) is
// stopped as task_stop stops it (TaskStops: the runner ends the agent, the run keeps what it has and its task is blocked). The stops
// go out together, each in a scope of its own (ScopedTaskStops) and with a time limit, so a slow runner costs one wait. The Cancel then waits, up to a
// limit, for those runs to settle their tasks, so that it can end the steps as cancelled; a run that does not stop in time is
// reported, never left unmentioned.
public sealed class FlowRunStops(PowerLoomDbContext db, ScopedTaskStops stops, IOptions<RunnerOptions> options, ILogger<FlowRunStops> logger)
{
    private const int BadGateway = 502;

    public static bool IsRunning(LocalItem task) => task.Status == ItemStatus.InProgress && AgentStages.IsAgentTask(task.Assignee);

    public async Task<StoppedRuns> StopAsync(string executionId, CancellationToken cancellation)
    {
        var running = (await FlowExecutionTasks.LoadAllAsync(db, executionId, cancellation)).Where(IsRunning).Select(task => task.Id).ToList();
        var answers = await Task.WhenAll(running.Select(taskId => TryStopAsync(taskId, cancellation)));
        var stopped = answers.Where(answer => answer.Outcome.Ok).Select(answer => answer.TaskId).ToList();
        var warnings = answers.Where(answer => IsUnanswered(answer.Outcome)).Select(answer => UnansweredWarning(answer.TaskId, answer.Outcome.Problem!)).ToList();
        var stillRunning = await WaitForSettledAsync(stopped, cancellation);

        warnings.AddRange(stillRunning.Select(StillRunningWarning));

        return new StoppedRuns(stopped, warnings);
    }

    private async Task<(string TaskId, Outcome<StoppedTask> Outcome)> TryStopAsync(string taskId, CancellationToken cancellation)
    {
        using var limit = CancellationTokenSource.CreateLinkedTokenSource(cancellation);

        limit.CancelAfter(options.Value.StopTimeout);

        try
        {
            return (taskId, await stops.StopAsync(taskId, limit.Token));
        }
        catch (Exception error) when (error.IsRunnerFailure(cancellation))
        {
            logger.LogWarning(error, "cancel: the runner didn't stop {Task}", taskId);

            return (taskId, Outcome<StoppedTask>.Failure(new Problem(BadGateway, $"The agent-runner didn't answer: {error.Message}")));
        }
    }

    // A refusal of any other kind means the task is not in progress any more: its run ended meanwhile, so there is nothing to stop.
    private static bool IsUnanswered(Outcome<StoppedTask> outcome) => !outcome.Ok && outcome.Problem.Status == BadGateway;

    private static string UnansweredWarning(string taskId, Problem problem)
    {
        return $"{taskId} was not stopped ({problem.Detail}); its run finishes by itself, and the cancelled execution places nothing more.";
    }

    private async Task<List<string>> WaitForSettledAsync(IReadOnlyList<string> taskIds, CancellationToken cancellation)
    {
        var waited = Stopwatch.StartNew();
        var running = await InProgressAsync(taskIds, cancellation);

        while (running.Count > 0 && waited.Elapsed < options.Value.StopSettleTimeout)
        {
            await Task.Delay(options.Value.StopPollInterval, cancellation);
            running = await InProgressAsync(taskIds, cancellation);
        }

        return running;
    }

    private Task<List<string>> InProgressAsync(IReadOnlyList<string> taskIds, CancellationToken cancellation)
    {
        return db.LocalItems.AsNoTracking().Where(task => taskIds.Contains(task.Id) && task.Status == ItemStatus.InProgress).Select(task => task.Id).ToListAsync(cancellation);
    }

    private string StillRunningWarning(string taskId)
    {
        return $"{taskId}'s run was told to stop but is still working after {options.Value.StopSettleTimeout.TotalSeconds:0} seconds; it ends by itself, and its step stays as that run leaves it.";
    }
}
