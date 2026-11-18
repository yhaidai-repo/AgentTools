using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using PowerLoom.Contracts;
using PowerLoom.Features.Agents.RunOutputs.Models;
using PowerLoom.Persistence.Enums;
using PowerLoom.Persistence.Items;

namespace PowerLoom.Features.Agents.RunOutputs.Handlers;

// A re-run task gets a new result; the earlier ones stay for history but no longer count (status through the one status path).
public sealed class SupersedeResultsOutputHandler : IRunOutputHandler
{
    public string Kind => "supersede-results";

    public async Task<Outcome<AppliedOutput>> ApplyAsync(OutputContext context, JsonElement payload, CancellationToken cancellation)
    {
        var read = OutputPayloads.Read<SupersedeResultsOutput>(payload, Kind);

        if (!read.Ok)
            return Outcome<AppliedOutput>.Failure(read.Problem);

        var request = read.Value;
        var earlier = await context.Db.LocalItems.Where(item => item.ParentId == request.TaskId && item.Kind == ItemKinds.ResearchResult && item.Status == ItemStatus.Final && item.Id != request.KeepId).ToListAsync(cancellation);

        foreach (var result in earlier)
            await ItemStatusChange.SetAsync(context.Db, result, ItemStatus.Superseded, request.Actor, context.RunId, cancellation);

        return Outcome<AppliedOutput>.Success(AppliedOutput.Of(null));
    }
}
