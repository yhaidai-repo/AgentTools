using System.Text.Json;
using System.Text.Json.Nodes;
using Microsoft.EntityFrameworkCore;
using PowerLoom.Domain.Tasks.Models;
using PowerLoom.Features.Schedule.Models;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;
using PowerLoom.Persistence.Items;

namespace PowerLoom.Features.Schedule;

// How a proposed schedule is stored as a task for the user: the save to send in `data.workScheduleProposal`, and an answer
// form of buttons (a click submits it).
public static class ScheduleProposalItem
{
    public const string DecisionField = "decision";
    public const string Apply = "Apply";
    public const string Reject = "Reject";

    private const string Key = "workScheduleProposal";

    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    // The proposals, in any status.
    public static IQueryable<LocalItem> All(PowerLoomDbContext db)
    {
        return db.LocalItems.FromSql($"select * from local_item where data->'workScheduleProposal' is not null");
    }

    public static string DataOf(ScheduleProposalMarker marker)
    {
        var data = new JsonObject
        {
            ["form"] = FormNode(),
            [Key] = JsonSerializer.SerializeToNode(marker, Json),
        };

        return data.ToJsonString();
    }

    // The proposal a person's answer applies, or null: another item, another decision, or another button.
    public static ScheduleProposalMarker? AppliedBy(LocalItem item, CloseItemRequest request)
    {
        var isDone = item.Kind == ItemKinds.Human && request.Decision == CloseDecision.Done;

        return isDone && IsApply(request.Answers) ? MarkerOf(item.Data) : null;
    }

    private static ScheduleProposalMarker? MarkerOf(string? data)
    {
        if (string.IsNullOrEmpty(data))
            return null;

        return JsonNode.Parse(data)?[Key]?.Deserialize<ScheduleProposalMarker>(Json);
    }

    private static bool IsApply(IReadOnlyDictionary<string, JsonElement>? answers)
    {
        return answers is not null && answers.TryGetValue(DecisionField, out var value) && value.ValueKind == JsonValueKind.String && value.GetString() == Apply;
    }

    private static JsonObject FormNode() => new()
    {
        ["fields"] = new JsonArray(new JsonObject
        {
            ["id"] = DecisionField,
            ["label"] = "Apply the new schedule?",
            ["kind"] = "buttons",
            ["options"] = new JsonArray(Apply, Reject),
        }),
    };
}
