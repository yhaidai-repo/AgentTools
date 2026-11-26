namespace PowerLoom.Features.Flows.Coordinator.Models;

// What the Coordinator's action did: the item and its status now.
public sealed record CoordinatorResolved(string ItemId, string Status);
