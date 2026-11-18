using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using PowerLoom.Contracts;
using PowerLoom.Features.Agents.RunOutputs.Models;
using PowerLoom.Persistence.Entities;

namespace PowerLoom.Features.Agents.RunOutputs.Handlers;

// A refinement version of the PBI, numbered by PowerLoom. In the same step as the tasks the run made (KI-017): a save that fails takes them back.
public sealed class RefinementOutputHandler : IRunOutputHandler
{
    public string Kind => "refinement";

    public async Task<Outcome<AppliedOutput>> ApplyAsync(OutputContext context, JsonElement payload, CancellationToken cancellation)
    {
        var read = OutputPayloads.Read<RefinementOutput>(payload, Kind);

        if (!read.Ok)
            return Outcome<AppliedOutput>.Failure(read.Problem);

        var refinement = read.Value;

        if (!await context.Db.WorkItems.AnyAsync(row => row.AdoId == refinement.PbiId, cancellation))
            return Outcome<AppliedOutput>.Failure(Problem.NotFound($"PBI-{refinement.PbiId} isn't in PowerLoom."));

        var latest = await context.Db.Refinements.Where(row => row.PbiId == refinement.PbiId).MaxAsync(row => (int?)row.Version, cancellation);
        var version = (latest ?? 0) + 1;

        context.Aliases["@item.refinementVersion"] = version.ToString();
        context.Db.Refinements.Add(RowOf(context, refinement, version));
        await context.Db.SaveChangesAsync(cancellation);

        return Outcome<AppliedOutput>.Success(AppliedOutput.Of(new { version }, $"PBI-{refinement.PbiId}-refinement v{version}"));
    }

    private static Refinement RowOf(OutputContext context, RefinementOutput refinement, int version)
    {
        return new Refinement
        {
            PbiId = refinement.PbiId, Version = version, RunId = context.RunId, Summary = refinement.Summary, ScopeIn = refinement.ScopeIn.GetRawText(), ScopeOut = refinement.ScopeOut.GetRawText(), AcGaps = refinement.AcGaps.GetRawText(),
            Dependencies = refinement.Dependencies.GetRawText(), Repos = refinement.Repos.GetRawText(), Assumptions = refinement.Assumptions.GetRawText(), RelevantDocs = refinement.RelevantDocs.GetRawText(),
            DocsRead = refinement.DocsRead.GetRawText(), Skills = refinement.Skills.GetRawText(), Details = refinement.Details?.GetRawText(),
        };
    }
}
