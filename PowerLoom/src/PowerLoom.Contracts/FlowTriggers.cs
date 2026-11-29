namespace PowerLoom.Contracts;

// The events a sync raises for the flows that listen to them (PowerLoom Flow, sync triggers): the words of `flow.trigger`
// and of `flow_trigger_event.trigger`, as the TypeScript side spells them (packages/db/src/models/FlowTrigger.ts). None has an
// "assigned" condition (user decision 2026-11-09). `ado.newPbi` is the one trigger for new work: it also covers a new assigned ADO
// Task, which brings its PBI (user decision 2026-11-11; `ado.newTask` was folded into it).
public static class FlowTriggers
{
    // Not a trigger: what flow.save takes to clear a flow's trigger (left out, the flow keeps its own).
    public const string None = "none";

    public const string NewBug = "ado.newBug";

    public const string NewPbi = "ado.newPbi";

    // Not a trigger any more: events of the trigger folded into `ado.newPbi` stay recorded, and the executions they started keep reading them.
    public const string FoldedNewTask = "ado.newTask";

    // A mail in a connected mailbox that matches the flow's own filter (sender, subject); one event per mail and flow (plan AD).
    public const string NewMail = "mail.new";

    // A draft in a vault's draft/ folder the draft scan has not seen before; one event per vault, draft name and capture id (plan AI).
    public const string NewDraft = "vault.newDraft";

    // A timetable: the flow's own schedule (FlowSchedule) decides when; each tick runs it on a new task named after the flow and the date.
    public const string Schedule = "schedule";

    public const string PrAssigned = "pr.assigned";

    public const string PrNewComment = "pr.newComment";

    public static readonly IReadOnlyList<string> All = [NewBug, NewPbi, NewMail, NewDraft, PrAssigned, PrNewComment, Schedule];

    public static bool IsKnown(string? trigger) => trigger is not null && All.Contains(trigger);

    public static bool IsPullRequest(string trigger) => trigger is PrAssigned or PrNewComment;

    public static bool IsMail(string trigger) => trigger == NewMail;

    public static bool IsDraft(string trigger) => trigger == NewDraft;

    public static bool IsSchedule(string trigger) => trigger == Schedule;
}
