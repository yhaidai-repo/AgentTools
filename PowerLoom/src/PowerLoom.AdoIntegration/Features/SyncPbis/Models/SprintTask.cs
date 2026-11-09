namespace PowerLoom.AdoIntegration.Features.SyncPbis.Models;

// One of the user's sprint Tasks that is not a QA bug: what `ado.newTask` tells the flows about it.
public sealed record SprintTask(int Id, int? ParentId, string Title);
