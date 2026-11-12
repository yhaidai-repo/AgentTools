using System.Text.Json;
using PowerLoom.Contracts;

namespace PowerLoom.Features.Flows.Mail;

// A New mail flow's filter as `flow.trigger_filter` keeps it (JSON, camelCase), and the rules a saved filter must meet.
public static class MailFilterJson
{
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    public static MailTriggerFilter? Parse(string? stored)
    {
        return string.IsNullOrWhiteSpace(stored) ? null : JsonSerializer.Deserialize<MailTriggerFilter>(stored, Json);
    }

    public static string? Serialize(MailTriggerFilter? filter) => filter is null ? null : JsonSerializer.Serialize(filter, Json);

    // Blank texts are no condition; the texts are trimmed.
    public static MailTriggerFilter Normalised(MailTriggerFilter filter)
    {
        return new MailTriggerFilter(NullIfBlank(filter.Sender), NullIfBlank(filter.Subject), filter.RequireDmarcPass == true ? true : null, NullIfBlank(filter.Mailbox));
    }

    // A New mail flow needs a condition (the trigger starts a paid run per mail); the sender is one address or one domain.
    public static Problem? ProblemOf(string? trigger, MailTriggerFilter? filter)
    {
        if (trigger != FlowTriggers.NewMail)
            return null;

        if (filter is null || filter.IsEmpty)
            return Problem.Invalid("A New mail flow needs a sender (an address or a domain) or a subject text: without one it would start for every mail.");

        return SenderProblem(filter.Sender);
    }

    private static Problem? SenderProblem(string? sender)
    {
        if (sender is null)
            return null;

        var valid = !sender.Any(char.IsWhiteSpace) && sender.Count(character => character == '@') <= 1 && sender.TrimStart('@').Length > 2;

        return valid ? null : Problem.Invalid($"Sender \"{sender}\" isn't an address (name@example.com) or a domain (example.com).");
    }

    private static string? NullIfBlank(string? text) => string.IsNullOrWhiteSpace(text) ? null : text.Trim();
}
