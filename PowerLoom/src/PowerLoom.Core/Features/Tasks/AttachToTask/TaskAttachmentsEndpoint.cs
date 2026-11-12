using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.EntityFrameworkCore;
using PowerLoom.Contracts;
using PowerLoom.Features.Pbis.Attachments.Models;
using PowerLoom.Infrastructure.Attachments;
using PowerLoom.Infrastructure.Attachments.Models;
using PowerLoom.Infrastructure.Backlog;
using PowerLoom.Infrastructure.Http;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Enums;
using Wolverine;
using Wolverine.Http;

namespace PowerLoom.Features.Tasks.AttachToTask;

// Files for a task while it is still to do (user decision 2026-11-06): stored on the task, and on its PBI when it has one,
// so the PBI's later agents see them too. A task without a PBI keeps them to itself; its agent reads them on its next run.
public static class TaskAttachmentsEndpoint
{
    private const string Actor = "human";

    private static readonly ItemStatus[] TakesFiles = [ItemStatus.Open, ItemStatus.InProgress, ItemStatus.Blocked];

    [WolverinePost("/api/tasks/{id}/attachments")]
    public static async Task<Results<Ok<StoredAttachments>, ProblemHttpResult>> Post(string id, IFormFileCollection files, PowerLoomDbContext db, IMessageBus bus, CancellationToken cancellation)
    {
        if (files.Count == 0)
            return Problem.Invalid("Choose, paste or drop a file.").ToProblemResult();

        var task = await db.LocalItems.AsNoTracking().Where(item => item.Id == id).Select(item => new { item.PbiId, item.Status }).SingleOrDefaultAsync(cancellation);

        if (task is null)
            return Problem.NotFound($"{id} isn't in PowerLoom.").ToProblemResult();

        if (!TakesFiles.Contains(task.Status))
            return Problem.Conflict($"{id} is closed; files go on a task that is still to do.").ToProblemResult();

        var uploads = await FormUploads.ReadAsync(files, cancellation);
        var stored = await AttachmentStore.StoreAsync(db, uploads, new AttachmentTarget(task.PbiId, id, null), cancellation);

        if (!stored.Ok)
            return stored.Problem!.ToProblemResult();

        await PbiChanges.PublishItemAsync(db, bus, task.PbiId, id, Actor, cancellation);

        return TypedResults.Ok(new StoredAttachments(stored.Value!, stored.Value!.Select(BacklogPaths.AttachmentRef).ToList()));
    }
}
