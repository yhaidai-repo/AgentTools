using Microsoft.EntityFrameworkCore;
using PowerLoom.Contracts;
using PowerLoom.Domain.Repos;
using PowerLoom.Features.Flows.Engine;
using PowerLoom.Features.Flows.Models;
using PowerLoom.Features.Tasks.CreateTask.Models;
using PowerLoom.Features.Tasks.Schedules;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;

namespace PowerLoom.Features.Flows;

// A task schedule that points at a flow (user decision 2026-11-06): each tick starts an execution of the flow's latest
// saved version for a new task made from the schedule's params, unless the execution the schedule started last still
// runs. A refused run is the tick's result, as a refused task is for any schedule.
public sealed class ScheduledFlowRuns(PowerLoomDbContext db, FlowRunTargets targets, FlowExecutions executions)
{
    // The task the schedule creates is checked as the run would check it. Its type is the kind of the flow's first start
    // node, the node the new task becomes the task of.
    public async Task<Outcome<NewTask>> TaskAsync(NewTask draft, string flowId, CancellationToken cancellation)
    {
        var flow = await db.Flows.AsNoTracking().SingleOrDefaultAsync(row => row.Id == flowId && row.Vault == draft.Vault, cancellation);

        if (flow is null)
            return Outcome<NewTask>.Failure(Problem.NotFound($"Flow {flowId} isn't in vault {draft.Vault}."));

        var graph = FlowGraph.Of(FlowJson.Parse(flow.Definition));
        var problem = await targets.ProblemAsync(draft.Vault, TargetOf(draft.Title, draft.Description, draft.AcceptanceCriteria, draft.PbiId), graph, cancellation) ?? await ReposProblemAsync(draft, cancellation);

        return problem is null ? Outcome<NewTask>.Success(draft with { Type = graph.StartNodes[0].Kind! }) : Outcome<NewTask>.Failure(problem);
    }

    public async Task<string> TickAsync(TaskSchedule schedule, CancellationToken cancellation)
    {
        var running = await RunningExecutionIdAsync(schedule.Id, cancellation);

        if (running is not null)
            return $"{running} still runs; no new execution";

        var parameters = TaskParams.Of(schedule.Params);
        var input = new RunFlowInput(schedule.Vault, TargetOf(schedule.Name, parameters.Description, parameters.AcceptanceCriteria, parameters.PbiId));
        var started = await executions.RunAsync(schedule.FlowId!, input, new ScheduledRun(schedule.Id, parameters.Repos ?? []), cancellation);

        return started.Ok ? $"{started.Value.Id} started" : $"no execution: {started.Problem.Detail}";
    }

    private static FlowTargetInput TargetOf(string title, string description, string acceptanceCriteria, int? pbiId)
    {
        return new FlowTargetInput(FlowTargetKinds.NewTask, pbiId, null, title, description, acceptanceCriteria);
    }

    // A task takes the repos to read only without a PBI, as TaskCreation checks them.
    private async Task<Problem?> ReposProblemAsync(NewTask draft, CancellationToken cancellation)
    {
        if (draft.PbiId is not null)
            return null;

        var unknown = await RepoCatalog.UnknownReposProblemAsync(db, draft.Vault, draft.Repos, cancellation);

        return unknown is null ? null : Problem.Invalid(unknown);
    }

    private Task<string?> RunningExecutionIdAsync(int scheduleId, CancellationToken cancellation)
    {
        return db.FlowExecutions.AsNoTracking().Where(execution => execution.ScheduleId == scheduleId && execution.Status == FlowStatuses.Running).Select(execution => execution.Id).FirstOrDefaultAsync(cancellation);
    }
}
