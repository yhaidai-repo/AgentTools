using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using PowerLoom.Contracts;
using PowerLoom.Features.Agents.RunOutputs.Models;

namespace PowerLoom.Features.Agents.RunOutputs.Handlers;

// The branch a PBI is planned and built on: the one stored at its first use, so a parent chain that changes later never
// moves the work. Two first runs may race: only the first finds the branch unset, and both are answered with the one that won.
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

        var work = read.Value;

        await context.Db.Database.ExecuteSqlAsync($"update work_item set work_branch = {work.Branch} where ado_id = {work.AdoId} and work_branch is null", cancellation);

        var stored = await context.Db.WorkItems.AsNoTracking().Where(row => row.AdoId == work.AdoId).Select(row => row.WorkBranch).SingleOrDefaultAsync(cancellation);

        return stored is null ? Outcome<AppliedOutput>.Failure(Problem.NotFound($"PBI-{work.AdoId} isn't in PowerLoom.")) : Outcome<AppliedOutput>.Success(AppliedOutput.Of(new { branch = stored }));
    }
}
