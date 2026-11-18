using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using PowerLoom.Contracts;
using PowerLoom.Features.Agents.RunOutputs.Models;

namespace PowerLoom.Features.Agents.RunOutputs.Handlers;

// The implementation agent reads the review's answers itself (user decision 2026-10-29): its tasks are marked, so the gate
// lets a review that asked for changes through to it (HandoffGates) and it hands the changes back to planning.
public sealed class ReviewReadersOutputHandler : IRunOutputHandler
{
    public string Kind => "review-readers";

    public async Task<Outcome<AppliedOutput>> ApplyAsync(OutputContext context, JsonElement payload, CancellationToken cancellation)
    {
        var read = OutputPayloads.Read<ReviewReadersOutput>(payload, Kind);

        if (!read.Ok)
            return Outcome<AppliedOutput>.Failure(read.Problem);

        var ids = read.Value.TaskIds.ToArray();

        await context.Db.Database.ExecuteSqlAsync($"update local_item set data = coalesce(data, '{{}}'::jsonb) || jsonb_build_object('readsReview', true) where id = any({ids})", cancellation);

        return Outcome<AppliedOutput>.Success(AppliedOutput.Of(null));
    }
}
