using PowerLoom.Contracts;
using PowerLoom.Features.Pbis.Notes;
using PowerLoom.Infrastructure.Backlog;
using PowerLoom.Persistence;

namespace PowerLoom.Features.Pbis.Delete;

// The deleted PBI's folder in the backlog vault goes with everything in it (its tasks, runs, files and the child items that
// were deleted with it, nested in it), and the index is written without it. What belongs to a work item that is still in
// PowerLoom stays: a child that was re-parented but not moved out yet has its notes in that folder, and its next render moves
// them to its new place. Nothing is removed or written while the backlog folder may not be mounted.
public static class PbiDeletedHandler
{
    public static async Task Handle(PbiDeleted message, BacklogFiles files, PbiNoteWriter notes, BacklogRootCheck root, PowerLoomDbContext db, ILogger<PbiDeleted> logger, CancellationToken cancellation)
    {
        if (message.VaultPath is null)
            return;

        var usable = await root.ForWritingAsync(message.Vault, cancellation);

        if (!usable.Ok)
        {
            logger.LogWarning("notes PBI-{AdoId} not removed: {Reason}", message.AdoId, usable.Problem.Detail);

            return;
        }

        var folder = BacklogTree.FolderOf(message.VaultPath);
        var keep = await BacklogLiveRows.PathsUnderAsync(db, message.Vault, folder, [], cancellation);

        files.RemoveFolderExcept(message.Vault, folder, keep);
        await notes.WriteIndexAsync(message.Vault, cancellation);

        if (keep.Count > 0)
            logger.LogWarning("notes PBI-{AdoId} removed; {Kept} paths of work items still in PowerLoom stay in its folder until they are rendered again", message.AdoId, keep.Count);
        else
            logger.LogInformation("notes PBI-{AdoId} removed", message.AdoId);
    }
}
