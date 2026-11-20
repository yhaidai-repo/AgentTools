using System.Text.Json;
using System.Text.Json.Nodes;
using PowerLoom.Features.Docs.Facts.Models;

namespace PowerLoom.Features.Docs.Facts;

// How a fact proposal is stored as a question for the user: the claim and where it goes in `data.fact`, and an answer form
// of two buttons (a click submits it), so the user accepts or rejects in one step on the item page or through item_close.
public static class FactProposalItem
{
    public const string DecisionField = "decision";
    public const string Accept = "Accept";
    public const string Reject = "Reject";

    private const string FactKey = PowerLoom.Domain.Tasks.ItemData.FactProposalKey;
    private const int TitleMax = 120;

    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web) { DefaultIgnoreCondition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingNull };

    public static string TitleOf(ProposeFactRequest request)
    {
        var title = $"Fact for {request.Project}: {request.Claim}";

        return title[..Math.Min(title.Length, TitleMax)];
    }

    public static string BodyOf(ProposeFactRequest request, string registerPath)
    {
        var lines = new List<string> { $"Proposed fact for the project **{request.Project}**:", "", $"> {request.Claim}", "" };

        if (!string.IsNullOrWhiteSpace(request.CheckedIn))
            lines.Add($"Checked in: {request.CheckedIn}");

        lines.Add(request.RecheckDays is { } days ? $"Re-check period: {days} days." : "Re-check period: the vault's setting.");
        lines.Add($"Accept adds it to {registerPath} as the next FACT-nnn. Reject writes nothing.");

        return string.Join("\n", lines);
    }

    public static string DataOf(ProposeFactRequest request)
    {
        var data = new JsonObject
        {
            ["why"] = "A fact is a short claim proven right. Agents may treat Current facts as trusted knowledge, so only you confirm one.",
            ["options"] = new JsonArray(Accept, Reject),
            ["form"] = FormNode(),
            [FactKey] = JsonSerializer.SerializeToNode(new FactProposalData(request.Project, request.Claim, request.CheckedIn, request.RecheckDays, request.Context), Json),
        };

        return data.ToJsonString();
    }

    public static string WithWrittenId(string data, string id)
    {
        var root = JsonNode.Parse(data)!.AsObject();

        root[FactKey]!.AsObject()["writtenId"] = id;

        return root.ToJsonString();
    }

    public static FactProposalData? ProposalOf(string? data)
    {
        if (string.IsNullOrEmpty(data))
            return null;

        return JsonNode.Parse(data)?[FactKey]?.Deserialize<FactProposalData>(Json);
    }

    public static bool IsAcceptance(IReadOnlyDictionary<string, JsonElement>? answers) =>
        answers is not null && answers.TryGetValue(DecisionField, out var value) && value.ValueKind == JsonValueKind.String && value.GetString() == Accept;

    private static JsonObject FormNode() => new()
    {
        ["fields"] = new JsonArray(new JsonObject
        {
            ["id"] = DecisionField,
            ["label"] = "Add this fact?",
            ["kind"] = "buttons",
            ["options"] = new JsonArray(Accept, Reject),
        }),
    };
}
