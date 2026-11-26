using System.Text.Json;
using PowerLoom.Contracts;
using PowerLoom.Domain.Pbis;
using PowerLoom.Domain.Pbis.Models;
using PowerLoom.Features.Agents.RunOutputs.Models;

namespace PowerLoom.Features.Agents.RunOutputs.Handlers;

// A run asks for the branch of a PBI with none stored yet: PowerLoom names and stores it (WorkBranches) and answers what is stored, with
// the branch it starts from (`base`, null for the repo's base branch) or what a person has to answer first (`baseQuestion`, WorkBases), and
// the PBI's active pull requests with their repo and source branch (`pullRequests`, WorkBranchPullRequests).
public sealed class WorkBranchOutputHandler(IRemoteBranches remote) : IRunOutputHandler
{
    public string Kind => "work-branch";

    public bool NeedsRun => false;

    public bool IsJournaled => false;

    public async Task<Outcome<AppliedOutput>> ApplyAsync(OutputContext context, JsonElement payload, CancellationToken cancellation)
    {
        var read = OutputPayloads.Read<WorkBranchOutput>(payload, Kind);

        if (!read.Ok)
            return Outcome<AppliedOutput>.Failure(read.Problem);

        var stored = await WorkBranches.StoreFirstAsync(context.Db, read.Value.AdoId, remote.MissingAsync, cancellation);

        return stored.Ok ? Outcome<AppliedOutput>.Success(AppliedOutput.Of(Answer(stored.Value))) : Outcome<AppliedOutput>.Failure(stored.Problem);
    }

    private static object Answer(WorkBranchPlace place) => new { branch = place.Branch, @base = place.Base.Branch, baseQuestion = place.Base.Question, pullRequests = place.PullRequests };
}
