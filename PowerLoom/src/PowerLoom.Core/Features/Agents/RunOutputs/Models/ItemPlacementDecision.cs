using PowerLoom.Persistence.Entities;

namespace PowerLoom.Features.Agents.RunOutputs.Models;

// `Existing` is the node's open task an Attach joins; `Review` the approval review the task waits for; `PredecessorIds` the tasks a new node task waits for.
public sealed record ItemPlacementDecision(ItemPlacementKind Kind, LocalItem? Existing, string? Review, List<string> PredecessorIds);
