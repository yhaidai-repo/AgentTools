namespace PowerLoom.AdoIntegration.Features.SyncPbis.Models;

// What the sync reads of a stored work item to decide whether ADO's copy must be fetched in full. `IsComplete`: the team's own fields,
// the attached files and the parent are all filled.
public sealed record WorkItemMirror(int AdoId, int Rev, bool IsComplete);
