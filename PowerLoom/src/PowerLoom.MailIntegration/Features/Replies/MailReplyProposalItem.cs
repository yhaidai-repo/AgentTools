using Microsoft.EntityFrameworkCore;
using PowerLoom.Domain.Tasks;
using PowerLoom.Domain.Tasks.Forms;
using PowerLoom.Domain.Tasks.Forms.Models;
using PowerLoom.Domain.Tasks.Models;
using PowerLoom.MailIntegration.Features.Replies.Models;
using PowerLoom.MailIntegration.Features.Reports;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;
using PowerLoom.Persistence.Enums;
using PowerLoom.Persistence.Items;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.Json.Serialization;

namespace PowerLoom.MailIntegration.Features.Replies;

// How a proposed reply is stored as a task for the user: the mail task in `data.mailReplyProposal`, and an answer form with the reply to
// edit and the buttons that submit it. A problem report sent as several mails gets one proposal: each run's draft is a part of it, and
// the reply box holds the parts one after the other.
public static class MailReplyProposalItem
{
    public const string ReplyField = "reply";
    public const string DecisionField = "decision";
    public const string Send = "Send";
    public const string DontSend = "Don't send";

    private const string Key = "mailReplyProposal";
    private const string PartSeparator = "\n\n";

    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web) { DefaultIgnoreCondition = JsonIgnoreCondition.WhenWritingNull };

    // The mail task's open proposals, their rows locked until the transaction ends.
    public static IQueryable<LocalItem> LockOpenOf(PowerLoomDbContext db, string taskId)
    {
        return db.LocalItems.FromSql($"select * from local_item where kind = 'human' and status in ('open', 'in-progress') and data->'mailReplyProposal'->>'taskId' = {taskId} for update");
    }

    // The open proposals a reply to this task's mail joins: its problem report's, and one made for the task before reports were kept; the
    // report's first, their rows locked until the transaction ends.
    public static IQueryable<LocalItem> LockOpenOfReport(PowerLoomDbContext db, string vault, string report, string taskId)
    {
        return db.LocalItems.FromSql($"""
            select * from local_item
            where kind = 'human' and status in ('open', 'in-progress') and vault = {vault}
              and (data->'mailReplyProposal'->>'report' = {report} or data->'mailReplyProposal'->>'taskId' = {taskId})
            order by data->'mailReplyProposal'->>'report' is null, created_at
            for update
            """);
    }

    // The problem report a mail belongs to, as one sender's report mails to one mailbox share it; null for any other mail.
    public static string? ReportOf(MailReplyTarget target)
    {
        return ProblemReportMail.ReferenceIn(target.Subject) is { } reference ? $"{reference}:{target.To}:{target.Mailbox.Id}" : null;
    }

    public static string BodyOf(MailReplyTarget target, IReadOnlyList<string> taskIds)
    {
        var mails = taskIds.Count == 1 ? $"the mail of task {taskIds[0]}" : $"the mails of tasks {string.Join(", ", taskIds)}";

        return $"The reply goes to {target.To}, from the mailbox \"{target.Mailbox.Name}\" that received {mails}.\n\nEdit it if needed, then choose {Send}. Nothing is mailed unless you do.";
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

    // The drafts of a proposal by mail: its parts, or the draft of one made before parts were kept as the part of its task.
    public static IReadOnlyList<MailReplyPart> PartsOf(LocalItem item)
    {
        var marker = ProposalOf(item.Data)!;

        return marker.Parts ?? [new MailReplyPart(marker.TaskId, null, DraftOf(item.Data!))];
    }

    // The parts with this one in place of its mail's earlier draft (by the same task, or by a copy of it from a start over), or after the
    // others for a mail that had none.
    public static List<MailReplyPart> WithPart(IReadOnlyList<MailReplyPart> parts, MailReplyPart part)
    {
        var hasMail = parts.Any(old => IsSameMail(old, part));

        return hasMail ? parts.Select(old => IsSameMail(old, part) ? part : old).ToList() : [.. parts, part];
    }

    private static bool IsSameMail(MailReplyPart old, MailReplyPart part) => old.TaskId == part.TaskId || (old.MailId is not null && old.MailId == part.MailId);

    public static string TextOf(IReadOnlyList<MailReplyPart> parts) => string.Join(PartSeparator, parts.Select(part => part.Text));

    // The proposal's data with this marker and its parts in the reply box; everything else is kept.
    public static string WithParts(string data, MailReplyProposalMarker marker)
    {
        var root = JsonNode.Parse(data)!.AsObject();

        root[Key] = JsonSerializer.SerializeToNode(marker, Json);
        ReplyFieldOf(root)["default"] = TextOf(marker.Parts!);

        return root.ToJsonString();
    }

    // The other tasks whose mails the reply answers.
    public static IReadOnlyList<string> AlsoAnsweredOf(MailReplyProposalMarker marker)
    {
        return (marker.Parts ?? []).Select(part => part.TaskId).Where(taskId => taskId != marker.TaskId).ToList();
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

    private static string DraftOf(string data) => (string?)ReplyFieldOf(JsonNode.Parse(data)!.AsObject())["default"] ?? "";

    private static JsonObject ReplyFieldOf(JsonObject root)
    {
        return root[AnswerForms.FormKey]!["fields"]!.AsArray().OfType<JsonObject>().Single(field => (string?)field["id"] == ReplyField);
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
