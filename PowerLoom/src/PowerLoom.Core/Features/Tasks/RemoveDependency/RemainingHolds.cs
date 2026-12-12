using PowerLoom.Domain.Pbis;
using PowerLoom.Domain.Tasks;
using PowerLoom.Domain.Tasks.Models;
using PowerLoom.Features.Flows.Coordinator;
using PowerLoom.Features.Tasks.RemoveDependency.Models;
using PowerLoom.Infrastructure.AgentConfig;
using PowerLoom.Infrastructure.AgentConfig.Models;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;
using PowerLoom.Persistence.Enums;

namespace PowerLoom.Features.Tasks.RemoveDependency;

// What holds an open task now, checked as the dispatcher checks it and kept on the task, so the answer and task_get show what
// still holds it instead of the last dispatch's holds minus one item. The wait holds are replaced by the fresh check; any other
// hold stays. A blocked task keeps its holds: nothing dispatches it.
public static class RemainingHolds
{
    public static async Task RefreshAsync(PowerLoomDbContext db, AgentConfigReader agents, LocalItem task, CancellationToken cancellation)
    {
        if (task.Status != ItemStatus.Open)
        {
            return;
        }

        var others = TaskDependencyRemoval.HeldReasonsOf(task).Where(reason => WaitHold.Of(reason) is null);
        var waits = await WaitsOfAsync(db, agents, task, cancellation);

        await TaskClaims.HoldAsync(db, task.Id, others.Concat(waits).Distinct().ToList(), cancellation);
    }

    // A task for any agent starts as soon as one of them may take it, so it waits only while each of them has a reason.
    private static async Task<List<string>> WaitsOfAsync(PowerLoomDbContext db, AgentConfigReader agents, LocalItem task, CancellationToken cancellation)
    {
        var wakeUp = await CoordinatorWake.CheckAsync(db, task, cancellation);
        var checks = new List<List<string>>();

        foreach (var agent in await TakersOfAsync(agents, task, cancellation))
            checks.Add(await TaskValidation.ValidateAsync(db, task, agent.Id, agent.WaitFor, agent.WebAccess, wakeUp.WaivedExecution, cancellation));

        // With no enabled agent for the task only the checks every agent makes apply: dependencies, gates and access.
        if (checks.Count == 0)
        {
            checks.Add(await TaskValidation.ValidateAsync(db, task, AgentStages.AgentIdOf(task.Assignee) ?? "", [], true, wakeUp.WaivedExecution, cancellation));
        }

        var reasons = checks.MinBy(check => check.Count)!;

        return reasons.Count == 0 ? reasons : [.. reasons, .. wakeUp.WaitsForPerson];
    }

    private static async Task<List<AgentSummary>> TakersOfAsync(AgentConfigReader agents, LocalItem task, CancellationToken cancellation)
    {
        var all = await agents.ListAsync(cancellation);

        return all.Where(agent => agent.Enabled && Takes(agent, task)).ToList();
    }

    private static bool Takes(AgentSummary agent, LocalItem task) =>
        task.Assignee == AgentStages.AssigneeOf(agent.Id) || (task.Assignee == AgentStages.AnyAgent && agent.Handles.Contains(task.Kind));
}
