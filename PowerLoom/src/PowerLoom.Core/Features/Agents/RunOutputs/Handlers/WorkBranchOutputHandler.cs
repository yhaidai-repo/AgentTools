using System.Text.Json;
using PowerLoom.Contracts;
using PowerLoom.Domain.Pbis;
using PowerLoom.Features.Agents.RunOutputs.Models;

namespace PowerLoom.Features.Agents.RunOutputs.Handlers;

// A run asks for the branch of a PBI with none stored yet: PowerLoom names and stores it (WorkBranches) and answers what is stored.
public sealed class WorkBranchOutputHandler : IRunOutputHandler
{
    public string Kind => "work-branch";

    public bool NeedsRun => false;

    public bool IsJournaled => false;

    public async Task<Outcome<AppliedOutput>> ApplyAsync(OutputContext context, JsonElement payload, CancellationToken cancellation)
    {
        var read = OutputPayloads.Read<WorkBranchOutput>(payload, Kind);

        if (!read.Ok)
            return Outcome<AppliedOutput>.Failure(read.Problem);

        var stored = await WorkBranches.StoreFirstAsync(context.Db, read.Value.AdoId, cancellation);

        return stored.Ok ? Outcome<AppliedOutput>.Success(AppliedOutput.Of(new { branch = stored.Value })) : Outcome<AppliedOutput>.Failure(stored.Problem);
    }
}
