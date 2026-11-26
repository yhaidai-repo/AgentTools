namespace PowerLoom.Features.Flows.Coordinator.Models;

// What the Coordinator does to an open item of its execution: answer a question or finish a person's task (form answers included), dismiss
// a question or cancel a person's task or a worker's task, or re-run a worker's blocked task.
public static class CoordinatorActions
{
    public const string Answer = "answer";
    public const string Dismiss = "dismiss";
    public const string Rerun = "rerun";

    public static readonly string[] All = [Answer, Dismiss, Rerun];
}
