using Microsoft.AspNetCore.Http.HttpResults;
using PowerLoom.Contracts;
using PowerLoom.Domain.Pbis;
using PowerLoom.Domain.Pbis.Models;
using PowerLoom.Features.Flows.Engine;
using PowerLoom.Features.Pbis.WorkBranch.Models;
using PowerLoom.Features.Tasks;
using PowerLoom.Infrastructure.Http;
using PowerLoom.Persistence;
using Wolverine;
using Wolverine.Http;

namespace PowerLoom.Features.Pbis.WorkBranch;

// The work branch set by hand (pbi.saveBranch), with its base when one is given: the next run on the PBI, or on a child item that shared its
// branch, uses the new ones.
public static class SaveWorkBranchEndpoint
{
    private const string Actor = "human";

    [WolverinePut("/api/pbis/{adoId}/work-branch")]
    public static async Task<Results<Ok<SavedWorkBranch>, ProblemHttpResult>> Put(int adoId, SaveWorkBranchRequest request, PowerLoomDbContext db, IMessageBus bus, FlowAdvancer flows, IRemoteBranches remote, CancellationToken cancellation)
    {
        var missing = await WorkBases.MissingProblemAsync(adoId, request.Base, remote.MissingAsync, cancellation);

        if (missing is not null)
        {
            return missing.ToProblemResult();
        }

        var saved = await WorkBranches.SaveAsync(db, adoId, request.Branch.Trim(), request.Base, cancellation);

        if (!saved.Ok)
            return saved.Problem.ToProblemResult();

        await PublishChangesAsync(db, bus, flows, saved.Value, cancellation);

        return TypedResults.Ok(saved.Value);
    }

    private static async Task PublishChangesAsync(PowerLoomDbContext db, IMessageBus bus, FlowAdvancer flows, SavedWorkBranch saved, CancellationToken cancellation)
    {
        foreach (var adoId in saved.MovedChildren.Prepend(saved.AdoId))
        {
            await SatisfiedTasks.CloseMetAsync(db, bus, flows, adoId, cancellation);
            await PbiChanges.PublishAsync(db, bus, adoId, Actor, cancellation);
        }
    }
}
