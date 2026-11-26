namespace PowerLoom.Persistence.Entities;

// A linked work item a review's fix task has: while the task is open, no other one takes it.
public partial class FixTaskWorkItem
{
    public string TaskId { get; set; } = null!;

    public int WorkItemId { get; set; }

    public virtual LocalItem Task { get; set; } = null!;

    public virtual WorkItem WorkItem { get; set; } = null!;
}
