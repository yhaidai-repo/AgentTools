namespace PowerLoom.MailIntegration.Client.Models;

// A plain-text mail from the account's own address, with its attachments and extra headers.
public sealed record OutgoingMail(string To, string Subject, string Text, IReadOnlyList<OutgoingFile> Files, IReadOnlyDictionary<string, string> Headers)
{
    public OutgoingMail(string to, string subject, string text)
        : this(to, subject, text, [], new Dictionary<string, string>())
    {
    }

    // The Message-Id of the mail this one answers: it sets In-Reply-To and References.
    public string? InReplyTo { get; init; }
}
