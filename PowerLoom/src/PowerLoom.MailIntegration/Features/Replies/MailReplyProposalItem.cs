using System.Text.Json;
using System.Text.Json.Nodes;
using Microsoft.EntityFrameworkCore;
using PowerLoom.Domain.Tasks;
using PowerLoom.Domain.Tasks.Forms;
using PowerLoom.Domain.Tasks.Forms.Models;
using PowerLoom.Domain.Tasks.Models;
using PowerLoom.MailIntegration.Features.Replies.Models;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;
using PowerLoom.Persistence.Enums;
using PowerLoom.Persistence.Items;

namespace PowerLoom.MailIntegration.Features.Replies;

// How a proposed reply is stored as a task for the user: the mail task in `data.mailReplyProposal`, and an answer form with the reply to
// edit and the buttons that submit it.
public static class MailReplyProposalItem
{
    public const string ReplyField = "reply";
    public const string DecisionField = "decision";
    public const string Send = "Send";
    public const string DontSend = "Don't send";

    private const string Key = "mailReplyProposal";

    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    // The mail task's open proposals, their rows locked until the transaction ends.
    public static IQueryable<LocalItem> LockOpenOf(PowerLoomDbContext db, string taskId)
    {
        return db.LocalItems.FromSql($"select * from local_item where kind = 'human' and status in ('open', 'in-progress') and data->'mailReplyProposal'->>'taskId' = {taskId} for update");
    }

    public static string DataOf(MailReplyProposalMarker marker, string draft)
    {
        var data = new JsonObject
        {
            [AnswerForms.FormKey] = FormNode(draft),
            [Key] = JsonSerializer.SerializeToNode(marker, Json),
        };

        return data.ToJsonString();
    }

    public static MailReplyProposalMarker? ProposalOf(string? data)
    {
        return ItemData.Has(data, Key) ? JsonNode.Parse(data!)![Key]!.Deserialize<MailReplyProposalMarker>(Json) : null;
    }

    // The text a person's answer sends, or null when it sends nothing. Only a task finished with the Send button sends: a cancellation
    // sends nothing, whatever answers come with it.
    public static string? ReplyToSend(LocalItem item, CloseItemRequest request)
    {
        var isDone = item.Kind == ItemKinds.Human && request.Decision == CloseDecision.Done;

        if (!isDone || AnswerOf(request, DecisionField) != Send)
            return null;

        // The page leaves an emptied box out of the answers: a missing reply is an empty one, never the proposed text in its place.
        return AnswerOf(request, ReplyField) ?? "";
    }

    private static string? AnswerOf(CloseItemRequest request, string field)
    {
        if (request.Answers is null || !request.Answers.TryGetValue(field, out var value))
            return null;

        return value.ValueKind == JsonValueKind.String ? value.GetString() : null;
    }

    private static JsonObject FormNode(string draft) => new()
    {
        ["fields"] = new JsonArray(
            new JsonObject
            {
                ["id"] = ReplyField,
                ["label"] = "Reply",
                ["kind"] = FieldKind.Text,
                ["required"] = false,
                ["default"] = draft,
            },
            new JsonObject
            {
                ["id"] = DecisionField,
                ["label"] = "Send the reply?",
                ["kind"] = FieldKind.Buttons,
                ["options"] = new JsonArray(Send, DontSend),
            }),
    };
}
