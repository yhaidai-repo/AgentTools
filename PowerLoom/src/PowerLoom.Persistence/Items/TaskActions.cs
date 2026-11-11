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
    ];

    private static readonly HashSet<string> NotTasks = [ItemKinds.Question, ItemKinds.Human, ItemKinds.Finding, ItemKinds.ResearchResult, ItemKinds.TestReport, ItemKinds.DemonstrationResult];

    public static bool IsTask(string kind) => !NotTasks.Contains(kind);

    public static bool IsListedAction(string kind) => All.Any(action => action.Kind == kind);
}
