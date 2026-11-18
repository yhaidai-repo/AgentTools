using System.Text.Json;
using System.Text.Json.Nodes;
using Microsoft.EntityFrameworkCore;
using PowerLoom.Contracts;
using PowerLoom.Features.Agents.RunOutputs.Models;

namespace PowerLoom.Features.Agents.RunOutputs.Handlers;

// An agent's useful Confluence pages join the PBI's list; pages already on it keep their entry (the user's wording wins).
public sealed class PbiPagesOutputHandler : IRunOutputHandler
{
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    public string Kind => "pbi-pages";

    public bool NeedsRun => false;

    public bool IsJournaled => false;

    public async Task<Outcome<AppliedOutput>> ApplyAsync(OutputContext context, JsonElement payload, CancellationToken cancellation)
    {
        var read = OutputPayloads.Read<PbiPagesOutput>(payload, Kind);

        if (!read.Ok)
            return Outcome<AppliedOutput>.Failure(read.Problem);

        var request = read.Value;
        var pbi = await context.Db.WorkItems.SingleOrDefaultAsync(row => row.AdoId == request.AdoId, cancellation);

        if (pbi is null)
            return Outcome<AppliedOutput>.Failure(Problem.NotFound($"PBI-{request.AdoId} isn't in PowerLoom."));

        var listed = JsonNode.Parse(pbi.ConfluencePages)!.AsArray();
        var added = NewPages(request.Pages, listed);

        foreach (var page in added)
            listed.Add(JsonSerializer.SerializeToNode(page, Json));

        pbi.ConfluencePages = listed.ToJsonString();
        await context.Db.SaveChangesAsync(cancellation);

        return Outcome<AppliedOutput>.Success(AppliedOutput.Of(new { added = added.Count }));
    }

    private static List<PbiPageChoice> NewPages(List<PbiPageChoice> pages, JsonArray listed)
    {
        var known = listed.Select(page => page!["url"]?.GetValue<string>()).ToHashSet();

        return pages.DistinctBy(page => page.Url).Where(page => !known.Contains(page.Url)).ToList();
    }
}
