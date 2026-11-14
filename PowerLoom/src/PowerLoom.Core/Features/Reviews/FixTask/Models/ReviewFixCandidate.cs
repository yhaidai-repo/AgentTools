namespace PowerLoom.Features.Reviews.FixTask.Models;

// One comment still to fix, as the budget sees it: its id and what it costs (the capped lengths of its issue and answer, counted by the database).
public sealed record ReviewFixCandidate(string Id, int Cost);
