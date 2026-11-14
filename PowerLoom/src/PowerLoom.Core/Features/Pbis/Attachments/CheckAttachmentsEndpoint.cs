using Microsoft.AspNetCore.Http.HttpResults;
using PowerLoom.Contracts;
using PowerLoom.Infrastructure.Attachments;
using PowerLoom.Infrastructure.Http;
using Wolverine.Http;

namespace PowerLoom.Features.Pbis.Attachments;

// Whether PowerLoom would take these files, asked before anything is created for them (New task → Create and run): the
// store's own check, so the web never judges an upload itself. Nothing is stored.
public static class CheckAttachmentsEndpoint
{
    [WolverinePost("/api/attachments/check")]
    public static async Task<Results<NoContent, ProblemHttpResult>> Post(IFormFileCollection files, CancellationToken cancellation)
    {
        if (files.Count == 0)
            return Problem.Invalid("Choose, paste or drop a file.").ToProblemResult();

        var uploads = await FormUploads.ReadAsync(files, cancellation);
        var refusal = AttachmentStore.FirstRefusal(uploads);

        return refusal is null ? TypedResults.NoContent() : refusal.ToProblemResult();
    }
}
