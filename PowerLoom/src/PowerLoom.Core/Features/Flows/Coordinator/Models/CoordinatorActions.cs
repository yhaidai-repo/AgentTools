namespace PowerLoom.Features.Flows.Coordinator.Models;

// What the Coordinator does to an open item of its execution: answer a question or finish a person's task (form answers included), dismiss
// a question or cancel a person's task or a worker's task, continue a worker's blocked task, or approve a worker's hand-off to the next node of
// the flow (which starts that node's task; a dismissal rejects it).
public static class CoordinatorActions
{
    public const string Answer = "answer";
    public const string Dismiss = "dismiss";
    public const string Rerun = "rerun";
    public const string Approve = "approve";

    public static readonly string[] All = [Answer, Dismiss, Rerun, Approve];
}
