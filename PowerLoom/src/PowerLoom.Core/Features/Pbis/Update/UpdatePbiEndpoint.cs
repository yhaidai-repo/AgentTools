using Microsoft.AspNetCore.Http.HttpResults;
using PowerLoom.Contracts;
using PowerLoom.Domain.Pbis;
using PowerLoom.Domain.Pbis.Models;
using PowerLoom.Features.Tasks;
using PowerLoom.Infrastructure.Http;
using PowerLoom.Persistence;
using Wolverine;
using Wolverine.Http;

namespace PowerLoom.Features.Pbis.Update;

// A patch of a PBI's own fields (pbi.update): only the fields sent change.
public static class UpdatePbiEndpoint
{
    private const string Actor = "human";

    [WolverinePatch("/api/pbis/{adoId}")]
    public static async Task<Results<Ok<UpdatedPbi>, ProblemHttpResult>> Patch(int adoId, PbiPatch patch, PowerLoomDbContext db, IMessageBus bus, IRemoteBranches remote, CancellationToken cancellation)
    {
        var missing = await WorkBases.MissingProblemAsync(adoId, patch.Base, remote.MissingAsync, cancellation);

        if (missing is not null)
        {
            return missing.ToProblemResult();
        }

        var updated = await PbiUpdates.ApplyAsync(db, adoId, patch, cancellation);

        if (!updated.Ok)
            return updated.Problem.ToProblemResult();

        await PbiChanges.PublishAsync(db, bus, adoId, Actor, cancellation);

        return TypedResults.Ok(updated.Value);
    }
}
