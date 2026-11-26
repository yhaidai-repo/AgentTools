namespace PowerLoom.Features.Flows.Coordinator.Models;

// What waits in the Coordinator's execution when its run begins, oldest first.
public sealed record CoordinatorOpenItems(List<CoordinatorOpenItem> Items);
