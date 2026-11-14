using Microsoft.EntityFrameworkCore;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;
using PowerLoom.Persistence.Enums;

namespace PowerLoom.Domain.Tasks;

// The tasks of a flow execution carry `data.flowExecutionId`. They stay visible in Management but outside its pipeline (user
// decision 2026-11-11): the one-per-PBI check, the other-agents wait and the PBI's status ignore them, and inside an execution
// only the execution's own tasks are ignored.
public static class FlowTasks
{
    public const string ExecutionId = "flowExecutionId";
    public const string FlowId = "flowId";

    // A task created for a flow that starts next (New task → Create and run) names that flow and waits blocked until a flow's start claims it.
    public const string HeldFor = "forFlow";

    // The items that belong to no flow execution: what Management's pipeline sees.
    public static IQueryable<LocalItem> OutsideFlows(PowerLoomDbContext db)
    {
        return db.LocalItems.FromSql($"select * from local_item where coalesce(data->>'flowExecutionId', '') = ''");
    }

    // The items outside one execution (Management's, and other executions'): what a flow task waits for.
    public static IQueryable<LocalItem> OutsideExecution(PowerLoomDbContext db, string executionId)
    {
        return db.LocalItems.FromSql($"select * from local_item where coalesce(data->>'flowExecutionId', '') <> {executionId}");
    }

    // The execution a task belongs to; none for a task of Management, an empty marker included. The one reading of the marker.
    public static string? ExecutionIdOf(string? data) => ItemData.StringOf(data, ExecutionId) is { Length: > 0 } id ? id : null;

    // The flow the task was cut from, as the engine recorded it: what still names the flow after its execution is gone.
    public static string? FlowIdOf(string? data) => ItemData.StringOf(data, FlowId) is { Length: > 0 } id ? id : null;

    public static string? HeldForOf(string? data) => ItemData.StringOf(data, HeldFor) is { Length: > 0 } id ? id : null;

    // Blocked with the hold of New task → Create and run and in no execution yet: only a flow's start may take it.
    public static bool IsWaitingForFlow(LocalItem task) => task.Status == ItemStatus.Blocked && HeldForOf(task.Data) is not null && ExecutionIdOf(task.Data) is null;
}
