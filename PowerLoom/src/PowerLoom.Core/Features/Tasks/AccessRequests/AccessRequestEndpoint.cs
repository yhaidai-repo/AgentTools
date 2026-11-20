using Microsoft.AspNetCore.Http.HttpResults;
using PowerLoom.Features.Tasks.AccessRequests.Models;
using PowerLoom.Infrastructure.Http;
using PowerLoom.Persistence;
using Wolverine.Http;

namespace PowerLoom.Features.Tasks.AccessRequests;

// The agent-runner asks for access a tool was refused (single write API, stage 2): one human task per resource while it is open.
public static class AccessRequestEndpoint
{
    [WolverinePost("/api/access-requests")]
    public static async Task<Results<Ok<AccessRequested>, ProblemHttpResult>> Post(AccessRequestInput request, PowerLoomDbContext db, CancellationToken cancellation)
    {
        var requested = await AccessRequestWriter.RequestAsync(db, request, cancellation);

        return requested.ToResult();
    }
}
