using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using MimeKit;
using PowerLoom.Api.Tests.Reports;

namespace PowerLoom.Api.Tests.Inbox;

// Report mails as a flow's mailbox receives them (the provider's verdict is added by the fake mailbox): marked, with report.json.
internal static class ReportMails
{
    public const string Sender = "reporter@sender.example";

    public static readonly byte[] Png = [0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 1, 2, 3];

    public static JsonObject Document(Guid reportId, Action<JsonObject>? changeReport = null)
    {
        var report = SampleReport.Json();

        changeReport?.Invoke(report);

        return new JsonObject
        {
            ["schemaVersion"] = 1,
            ["reportId"] = reportId.ToString(),
            ["build"] = new JsonObject { ["migration"] = "20261127124155_ProblemReports", ["builtAt"] = "2026-11-27T12:00:00Z" },
            ["report"] = report,
        };
    }

    public static MimeMessage Mail(MailParts parts, string subject = "[PowerLoom report] The board stays empty (PR-1)", string from = Sender)
    {
        var message = new MimeMessage();

        message.From.Add(MailboxAddress.Parse(from));
        message.To.Add(MailboxAddress.Parse("reports@author.example"));
        message.Subject = subject;
        message.MessageId = parts.MessageId ?? $"report-{Guid.NewGuid():N}@sender.example";
        AddMarker(message, parts.Marked);
        message.Body = BodyOf(parts);

        return message;
    }

    public static string Json(JsonObject document) => document.ToJsonString(JsonSerializerOptions.Web);

    private static void AddMarker(MimeMessage message, bool marked)
    {
        if (marked)
            message.Headers.Add("X-PowerLoom-Report", "1");
    }

    private static Multipart BodyOf(MailParts parts)
    {
        var mixed = new Multipart("mixed") { new TextPart("plain") { Text = "Report: see report.json" } };

        foreach (var file in parts.Files ?? [])
            mixed.Add(Attachment(file.Name, file.Type, file.Content));

        if (parts.ReportJson is not null)
            mixed.Add(Attachment("report.json", "application/json", Encoding.UTF8.GetBytes(parts.ReportJson)));

        return mixed;
    }

    private static MimePart Attachment(string name, string type, byte[] content)
    {
        return new MimePart(ContentType.Parse(type))
        {
            Content = new MimeContent(new MemoryStream(content)),
            ContentDisposition = new ContentDisposition(ContentDisposition.Attachment),
            ContentTransferEncoding = ContentEncoding.Base64,
            FileName = name,
        };
    }
}
