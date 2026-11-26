namespace PowerLoom.Features.Flows.Coordinator.Models;

// An open item no going or successful run of the Coordinator was shown, with the wake-ups noted on it.
public sealed record CoordinatorUnseenItem(string Id, IReadOnlyList<long> Wakes);
