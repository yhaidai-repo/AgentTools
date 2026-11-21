using System.Text.Json;
using System.Text.Json.Nodes;
using PowerLoom.Features.Docs.Facts.Models;

namespace PowerLoom.Features.Docs.Facts;

// How a proposed claim is stored as a question for the user: the claim and where it goes in `data.fact`, and an answer form of
// buttons (a click submits it): add it as a fact, a known issue or an open question, or reject it. The proposer's recommended
// register comes first. A question made before kinds existed has Accept and Reject; its Accept still means a fact.
public static class FactProposalItem
{
    public const string DecisionField = "decision";
    public const string Accept = "Accept";
    public const string Reject = "Reject";

    private const string FactKey = PowerLoom.Domain.Tasks.ItemData.FactProposalKey;
    private const int TitleMax = 120;

    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web) { DefaultIgnoreCondition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingNull };

    public static string TitleOf(ProposeFactRequest request) => TitleOf(request.Project, request.Claim, ProposalKinds.Normalized(request.Kind));

    // The titles a proposal of this claim may already wait under, whatever kind it was proposed as.
    public static string[] TitlesOf(ProposeFactRequest request) => ProposalKinds.All.Select(kind => TitleOf(request.Project, request.Claim, kind)).ToArray();

    public static string BodyOf(ProposeFactRequest request)
    {
        var lines = new List<string> { $"Proposed for the project **{request.Project}**:", "", $"> {request.Claim}", "" };

        if (!string.IsNullOrWhiteSpace(request.CheckedIn))
            lines.Add($"Checked in: {request.CheckedIn}");

        lines.Add(request.RecheckDays is { } days ? $"Re-check period as a fact: {days} days." : "Re-check period as a fact: the vault's setting.");
        lines.AddRange(ProposalKinds.All.Select(kind => $"{ProposalKinds.ButtonOf(kind)} adds it to {ProposalKinds.RegisterPathOf(request.Project, kind)}."));
        lines.Add("Reject writes nothing.");

        return string.Join('\n', lines);
    }

    public static string DataOf(ProposeFactRequest request)
    {
        var options = OptionsOf(ProposalKinds.Normalized(request.Kind));
        var data = new JsonObject
        {
            ["why"] = "A fact is a short claim proven right. Agents may treat Current facts as trusted knowledge, so only you confirm one.",
            ["options"] = ToArray(options),
            ["recommended"] = options[0],
            ["form"] = FormNode(options),
            [FactKey] = JsonSerializer.SerializeToNode(new FactProposalData(request.Project, request.Claim, request.CheckedIn, request.RecheckDays, request.Context, null, ProposalKinds.Normalized(request.Kind)), Json),
        };

        return data.ToJsonString();
    }

    public static string WithWritten(string data, string id, string path)
    {
        var root = JsonNode.Parse(data)!.AsObject();

        root[FactKey]!.AsObject()["writtenId"] = id;
        root[FactKey]!.AsObject()["writtenPath"] = path;

        return root.ToJsonString();
    }

    public static FactProposalData? ProposalOf(string? data)
    {
        if (string.IsNullOrEmpty(data))
            return null;

        return JsonNode.Parse(data)?[FactKey]?.Deserialize<FactProposalData>(Json);
    }

    // The register the user chose, or null for a reject or an answer that is no choice.
    public static string? ChoiceOf(IReadOnlyDictionary<string, JsonElement>? answers)
    {
        if (answers is null || !answers.TryGetValue(DecisionField, out var value) || value.ValueKind != JsonValueKind.String)
            return null;

        var button = value.GetString();

        return button == Accept ? ProposalKinds.Fact : ProposalKinds.KindOfButton(button);
    }

    private static string TitleOf(string project, string claim, string kind)
    {
        var title = $"{ProposalKinds.TitleLabelOf(kind)} for {project}: {claim}";

        return title[..Math.Min(title.Length, TitleMax)];
    }

    // The recommended register first, the other two after it, Reject last.
    private static string[] OptionsOf(string recommended) =>
        [.. ProposalKinds.All.OrderBy(kind => kind == recommended ? 0 : 1).Select(ProposalKinds.ButtonOf), Reject];

    private static JsonArray ToArray(string[] options) => new([.. options.Select(option => JsonValue.Create(option))]);

    private static JsonObject FormNode(string[] options) => new()
    {
        ["fields"] = new JsonArray(new JsonObject
        {
            ["id"] = DecisionField,
            ["label"] = "Where should this go?",
            ["kind"] = "buttons",
            ["options"] = ToArray(options),
        }),
    };
}
