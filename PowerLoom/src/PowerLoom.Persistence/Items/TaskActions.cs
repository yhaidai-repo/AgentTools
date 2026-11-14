using PowerLoom.Persistence.Items.Models;

namespace PowerLoom.Persistence.Items;

// The fixed list of actions a task is (plan AB, user 2026-11-11): today's task types under the labels people use. An agent's
// "Takes tasks of type" picks from it; the types agents created in the UI add their own. The vault review and the meeting are
// system tasks, so a person doesn't pick them; the legacy design reads as Plan. Everything else in local_item (a question, a
// finding, a human task, a result) is another item, not a task.
public static class TaskActions
{
    public static readonly IReadOnlyList<TaskAction> All =
    [
        new(ItemKinds.Refinement, "Refine"),
        new(ItemKinds.Research, "Research"),
        new(ItemKinds.Planning, "Plan"),
        new(ItemKinds.Implement, "Implement"),
        new(ItemKinds.Test, "Test"),
        new(ItemKinds.Review, "Review"),
        new(ItemKinds.Demonstration, "Demonstrate"),
        new(ItemKinds.Docs, "Document"),
        new(ItemKinds.Fix, "Fix"),
    ];

    /// <summary>The system tasks a person doesn't pick: the system makes them (the vault review on its schedule).</summary>
    public static readonly IReadOnlyList<string> SystemKinds = [ItemKinds.VaultReview, ItemKinds.Meeting];

    /// <summary>The tasks only a person starts (Run now, agent_run, the review page): the agent's schedule never picks them. A fix task changes a pull request's branch, so the user decides when it runs.</summary>
    public static readonly IReadOnlyList<string> StartedByHand = [ItemKinds.Fix];

    private static readonly HashSet<string> NotTasks = [ItemKinds.Question, ItemKinds.Human, ItemKinds.Finding, ItemKinds.ResearchResult, ItemKinds.TestReport, ItemKinds.DemonstrationResult];

    public static bool IsTask(string kind) => !NotTasks.Contains(kind);
}
