namespace PowerLoom.Features.Reviews.FixTask.Models;

// One comment or linked work item still to fix, as the budget sees it: its id, what it costs (the capped lengths of its texts, counted by the
// database) and, for a work item, the open fix task that has it.
public sealed record ReviewFixCandidate(string Id, int Cost, string? HeldBy = null);
