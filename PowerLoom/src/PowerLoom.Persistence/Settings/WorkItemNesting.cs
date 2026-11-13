namespace PowerLoom.Persistence.Settings;

// When work items began to nest to any depth (plan AB): the migration WorkModelTasksOnly stores the moment in the global config, so a
// row older than it is known to predate nesting. The sync uses it to link such a row quietly (WorkItemStore).
public static class WorkItemNesting
{
    public const string StartedAtKey = "workItemNestingStartedAt";
}
