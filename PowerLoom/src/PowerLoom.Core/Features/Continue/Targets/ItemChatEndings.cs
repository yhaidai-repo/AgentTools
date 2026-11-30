using System.Text.Encodings.Web;
using System.Text.Json;
using PowerLoom.Domain.Pbis;
using PowerLoom.Domain.Tasks.Forms;
using PowerLoom.Domain.Tasks.Forms.Models;
using PowerLoom.Features.Docs.Records.Models;
using PowerLoom.Persistence.Entities;
using PowerLoom.Persistence.Items;

namespace PowerLoom.Features.Continue.Targets;

// The "At the end" section of an item's chat (user decision 2026-10-21): the PowerLoom tools that close the item, with
// its ids filled in, so the chat ends the session in PowerLoom instead of handing text over to paste.
public static class ItemChatEndings
{
    public const string Heading = "At the end";

    private const string AskFirst = "Show the user the exact input first and call the tool only after their yes.";

    // Placeholders like <the answer> stay readable: no < escapes in a note for a person.
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web) { Encoder = JavaScriptEncoder.UnsafeRelaxedJsonEscaping };

    public static string Markdown(LocalItem item)
    {
        var lines = AgentStages.IsAgentTask(item.Assignee) ? AgentTask(item) : ByKind(item);

        return string.Join("\n", lines.Select(line => $"- {line}").Prepend(AskFirst));
    }

    private static IEnumerable<string> ByKind(LocalItem item)
    {
        return item.Kind switch
        {
            ItemKinds.Question => Question(item),
            ItemKinds.Human => HumanTask(item),
            ItemKinds.Finding => Finding(item),
            _ => [],
        };
    }

    private static IEnumerable<string> Question(LocalItem item)
    {
        yield return FormClose(item, "Use the answer", "answer") ?? Close(item, "Use the answer", "answer", "<the answer, markdown>");
        yield return Close(item, "Dismiss the question", "dismiss", "<why it needs no answer>");
    }

    private static IEnumerable<string> HumanTask(LocalItem item)
    {
        yield return FormClose(item, "Task done", "done") ?? Close(item, "Task done", "done", "<note, or empty>");
        yield return Close(item, "Cancel the task", "cancel", "<why>");
    }

    private static IEnumerable<string> Finding(LocalItem item)
    {
        var data = FindingData.Parse(item.Data);
        var project = string.IsNullOrWhiteSpace(data?.Project) ? "<project folder name>" : data.Project;
        var impact = string.IsNullOrWhiteSpace(data?.Impact) ? "<impact, or empty>" : data.Impact;
        var action = string.IsNullOrWhiteSpace(data?.Action) ? "<suggested action, or empty>" : data.Action;
        var evidence = data?.Evidence is { Length: > 0 } ? data.Evidence : ["<reference or link, one per entry>"];
        var question = new { itemId = item.Id, adoId = item.PbiId, type = "question", project, title = "<final title>", text = "<final text>", impact, action, evidence, @default = new[] { "<default, one per entry>" }, options = new[] { "<option 1>", "<option 2>" } };
        var issue = new { itemId = item.Id, adoId = item.PbiId, type = "issue", project, title = "<final title>", text = "<final text>", impact, action, evidence, @default = new[] { "<workaround or default, one per entry>" } };

        yield return $"Submit to the vault as an open question: `{Tool("finding.submit")}` with {Serialize(question)}.";
        yield return $"Submit as a known issue: `{Tool("finding.submit")}` with {Serialize(issue)}.";
        yield return FormClose(item, "Answer it without a record", "answer") ?? Close(item, "Answer it without a record", "answer", "<the answer>");
        yield return Close(item, "Dismiss it", "dismiss", "<why>");
    }

    private static IEnumerable<string> AgentTask(LocalItem item)
    {
        var rerun = new { itemId = item.Id, adoId = item.PbiId, startOver = false };

        yield return $"Continue the task: `{Tool("task.rerun")}` with {Serialize(rerun)} (`startOver: true` is the Re-run: it starts from scratch, dropping the last run's conversation). Anything else for PowerLoom (an answer to a question it raised) goes through that item's own page.";
    }

    private static string Close(LocalItem item, string label, string decision, string resolution)
    {
        var input = new { itemId = item.Id, adoId = item.PbiId, decision, resolution };

        return $"{label}: `{Tool("item.close")}` with {Serialize(input)}.";
    }

    // An item with an answer form closes with `answers` per field (a step of an older human task is a text field `stepN`) and
    // the form's comment; null for an item without one.
    private static string? FormClose(LocalItem item, string label, string decision)
    {
        var form = AnswerForms.Has(item.Data) ? AnswerForms.Read(item.Data) : null;

        if (form is null || !form.Ok)
            return null;

        var answers = form.Value.Fields.ToDictionary(field => field.Id, Placeholder);
        var input = new { itemId = item.Id, adoId = item.PbiId, decision, answers, resolution = "<comment, or empty>" };

        return $"{label}: `{Tool("item.close")}` with {Serialize(input)}: one entry per field of the form (a left-out field takes its default, a buttons field is required); `resolution` is the form's comment.";
    }

    private static object Placeholder(FormField field)
    {
        return field.Kind switch
        {
            FieldKind.Select or FieldKind.Buttons => $"<{string.Join("|", field.Options)}>",
            FieldKind.Multiselect => new[] { "<option>" },
            FieldKind.Switch or FieldKind.Checkbox => true,
            FieldKind.Number => 0,
            _ => TextPlaceholder(field),
        };
    }

    private static string TextPlaceholder(FormField field)
    {
        var isStep = field.Id.StartsWith("step", StringComparison.Ordinal) && int.TryParse(field.Id[4..], out _);

        return isStep ? $"<result of step {field.Id[4..]}>" : $"<{field.Label}>";
    }

    private static string Tool(string command) => ChatNote.Tool(command);

    private static string Serialize(object input) => $"`{JsonSerializer.Serialize(input, Json)}`";
}
