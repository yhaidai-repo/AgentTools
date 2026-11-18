using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
using Microsoft.EntityFrameworkCore;
using PowerLoom.Contracts;
using PowerLoom.Features.Agents.RunOutputs.Models;
using PowerLoom.Persistence.Enums;
using PowerLoom.Persistence.Items;

namespace PowerLoom.Features.Agents.RunOutputs.Handlers;

// Saves the user's version of a finding and marks it in-progress; the worker's register job writes the record (the vault rules' "ask the
// user first" is this submit) and closes the finding. Not a run's output: it needs no run and no journal.
public sealed partial class FindingSubmitOutputHandler : IRunOutputHandler
{
    private const int TitleMax = 120;

    public string Kind => "finding-submit";

    public bool NeedsRun => false;

    public bool IsJournaled => false;

    public async Task<Outcome<AppliedOutput>> ApplyAsync(OutputContext context, JsonElement payload, CancellationToken cancellation)
    {
        var read = OutputPayloads.Read<FindingSubmitOutput>(payload, Kind);

        if (!read.Ok)
            return Outcome<AppliedOutput>.Failure(read.Problem);

        var request = read.Value;
        var problem = SubmitProblem(request);

        if (problem is not null)
            return Outcome<AppliedOutput>.Failure(Problem.Invalid(problem));

        var finding = await context.Db.LocalItems.SingleOrDefaultAsync(item => item.Id == request.ItemId && item.Kind == ItemKinds.Finding && item.PbiId == request.AdoId, cancellation);

        if (finding is null)
            return Outcome<AppliedOutput>.Failure(Problem.NotFound($"{request.ItemId} is not a finding of {(request.AdoId is null ? "no PBI" : $"PBI-{request.AdoId}")}."));

        if (finding.Status != ItemStatus.Open)
            return Outcome<AppliedOutput>.Failure(Problem.Conflict($"{finding.Id} is already {KebabCase(finding.Status)}."));

        var title = request.Title ?? "";

        finding.Title = title[..Math.Min(TitleMax, title.Length)];
        finding.Body = request.Text;
        finding.Data = DataOf(finding.Data, request).ToJsonString();
        await ItemStatusChange.SetAsync(context.Db, finding, ItemStatus.InProgress, "human", null, cancellation);

        return Outcome<AppliedOutput>.Success(AppliedOutput.Of(null));
    }

    // What the finding had before the submit, without the parts (a part the user cleared is gone), with the user's version.
    private static JsonObject DataOf(string? earlier, FindingSubmitOutput request)
    {
        var data = JsonNode.Parse(earlier ?? "{}")!.AsObject();

        foreach (var part in new[] { "impact", "action", "evidence" })
            data.Remove(part);

        data["type"] = request.Type;
        data["project"] = request.Project;
        data["default"] = JsonSerializer.SerializeToNode(request.Default);
        data["options"] = JsonSerializer.SerializeToNode(request.Options);

        if (!string.IsNullOrEmpty(request.Impact))
            data["impact"] = request.Impact;

        if (!string.IsNullOrEmpty(request.Action))
            data["action"] = request.Action;

        if (request.Evidence.Count > 0)
            data["evidence"] = JsonSerializer.SerializeToNode(request.Evidence);

        if (request.Context is { ValueKind: JsonValueKind.Object } context)
            data["context"] = JsonNode.Parse(context.GetRawText());

        return data;
    }

    private static string? SubmitProblem(FindingSubmitOutput request)
    {
        if (request.Type is not ("question" or "issue"))
            return "Choose open question or known issue.";

        if (!ProjectName().IsMatch(request.Project))
            return "The project is the vault folder name, e.g. PowerLoom.";

        return string.IsNullOrEmpty(request.Title) || string.IsNullOrEmpty(request.Text) ? "A title and the text are required." : null;
    }

    private static string KebabCase(ItemStatus status) => new KebabCaseNameTranslator().TranslateMemberName(status.ToString());

    [GeneratedRegex("^[a-z0-9-]+$")]
    private static partial Regex ProjectName();
}
