namespace PowerLoom.Contracts;

// The events a sync raises for the flows that listen to them (PowerLoom Flow, sync triggers): the words of `flow.trigger`
// and of `flow_trigger_event.trigger`, as the TypeScript side spells them (packages/db/src/models/FlowTrigger.ts). None has an
// "assigned" condition (user decision 2026-11-09).
public static class FlowTriggers
{
    // Not a trigger: what flow.save takes to clear a flow's trigger (left out, the flow keeps its own).
    public const string None = "none";

    public const string NewBug = "ado.newBug";

    public const string NewPbi = "ado.newPbi";

    public const string NewTask = "ado.newTask";

    public const string PrAssigned = "pr.assigned";

    public const string PrNewComment = "pr.newComment";

    public static readonly IReadOnlyList<string> All = [NewBug, NewPbi, NewTask, PrAssigned, PrNewComment];

    public static bool IsKnown(string? trigger) => trigger is not null && All.Contains(trigger);

    public static bool IsPullRequest(string trigger) => trigger is PrAssigned or PrNewComment;
}
