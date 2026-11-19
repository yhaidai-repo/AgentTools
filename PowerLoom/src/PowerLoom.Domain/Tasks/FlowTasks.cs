using Microsoft.EntityFrameworkCore;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;
using PowerLoom.Persistence.Enums;

namespace PowerLoom.Domain.Tasks;

// The tasks of a flow execution carry `local_item.flow_execution_id` (so do the findings they reported). They stay visible in Management but outside its pipeline (user
// decision 2026-11-11): the one-per-PBI check, the other-agents wait and the PBI's status ignore them, and inside an execution
// only the execution's own tasks are ignored.
public static class FlowTasks
{
    public const string FlowId = "flowId";

    // A task created for a flow that starts next (New task → Create and run) names that flow and waits blocked until a flow's start claims it.
    public const string HeldFor = "forFlow";

    // The items that belong to no flow execution: what Management's pipeline sees.
    public static IQueryable<LocalItem> OutsideFlows(PowerLoomDbContext db)
    {
        return db.LocalItems.FromSql($"select * from local_item where flow_execution_id is null");
    }

    // The items outside one execution (Management's, and other executions'): what a flow task waits for.
    public static IQueryable<LocalItem> OutsideExecution(PowerLoomDbContext db, string executionId)
    {
        return db.LocalItems.FromSql($"select * from local_item where flow_execution_id is distinct from {executionId}");
    }

    // The flow the task was cut from, as the engine recorded it: what still names the flow after its execution is gone.
    public static string? FlowIdOf(string? data) => ItemData.StringOf(data, FlowId) is { Length: > 0 } id ? id : null;

    public static string? HeldForOf(string? data) => ItemData.StringOf(data, HeldFor) is { Length: > 0 } id ? id : null;

    // The statuses of an execution that holds nothing any more (the words of FlowStatuses).
    public static readonly string[] FinishedExecutions = ["done", "failed", "cancelled"];

    // The hold of New task → Create and run and in no execution yet: only a flow's start may take it, whatever its status (a cancelled one too).
    public static bool IsWaitingForFlow(LocalItem task) => HeldForOf(task.Data) is not null && task.FlowExecutionId is null;
}
