using Microsoft.EntityFrameworkCore;
using PowerLoom.Domain.Tasks;
using PowerLoom.Features.Agents.RunOutputs.Models;
using PowerLoom.Persistence.Items;

namespace PowerLoom.Features.Agents.RunOutputs;

// An item a run makes for a person belongs to the task the run works for and, through it, to that task's flow execution, so the Tasks
// page shows it in the run's group. What the caller set wins; an execution that is already finished or cancelled is never inherited
// (the items output writes nothing into a cancelled one either), the item keeps its parent only.
public static class ItemRunLink
{
    public static async Task<ItemSpec> ApplyAsync(OutputContext context, ItemSpec spec, CancellationToken cancellation)
    {
        if (context.RunId <= 0 || !IsForPerson(spec) || (spec.ParentId is not null && spec.FlowExecutionId is not null))
            return spec;

        var link = await LinkOfAsync(context, cancellation);
        var execution = spec.FlowExecutionId ?? await ActiveExecutionAsync(context, link.FlowExecutionId, cancellation);

        return spec with { ParentId = spec.ParentId ?? link.TaskId, FlowExecutionId = execution };
    }

    private static bool IsForPerson(ItemSpec spec) => spec.Assignee == HumanTasks.Assignee && spec.Kind != ItemKinds.Finding;

    private static async Task<RunTaskLink> LinkOfAsync(OutputContext context, CancellationToken cancellation)
    {
        context.TaskLink ??= await ReadLinkAsync(context, cancellation);

        return context.TaskLink;
    }

    private static async Task<RunTaskLink> ReadLinkAsync(OutputContext context, CancellationToken cancellation)
    {
        var db = context.Db;
        var link = await db.AgentRuns.AsNoTracking()
            .Where(run => run.Id == context.RunId && run.ItemId != null)
            .Select(run => new RunTaskLink(run.ItemId, db.LocalItems.Where(item => item.Id == run.ItemId).Select(item => item.FlowExecutionId).FirstOrDefault()))
            .FirstOrDefaultAsync(cancellation);

        return link ?? RunTaskLink.None;
    }

    // Read with a shared row lock held to the end of the step, like the items output does, so a cancel waits for this commit.
    private static async Task<string?> ActiveExecutionAsync(OutputContext context, string? executionId, CancellationToken cancellation)
    {
        if (executionId is null)
            return null;

        var statuses = await context.Db.Database.SqlQuery<string>($"select status as \"Value\" from flow_execution where id = {executionId} for share").ToListAsync(cancellation);
        var status = statuses.FirstOrDefault();

        return status is null || FlowTasks.FinishedExecutions.Contains(status) ? null : executionId;
    }
}
