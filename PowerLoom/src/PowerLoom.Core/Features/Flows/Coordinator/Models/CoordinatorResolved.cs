namespace PowerLoom.Features.Flows.Coordinator.Models;

// What the Coordinator's action did: the item and its status now, and the task an approved hand-off started (null for any other action).
public sealed record CoordinatorResolved(string ItemId, string Status, string? StartedTask = null);
