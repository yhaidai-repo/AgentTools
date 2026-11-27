using System.Net;
using System.Net.Sockets;
using System.Text;
using MailKit.Security;
using MimeKit;
using PowerLoom.MailIntegration.Client;
using PowerLoom.MailIntegration.Client.Models;
using PowerLoom.MailIntegration.Features.Reports;
using PowerLoom.MailIntegration.Settings;
using PowerLoom.Persistence.Entities;

namespace PowerLoom.Api.Tests.Reports;

// The real MailKit sender (with the connection security switched off) against an SMTP server on this machine that keeps what it was given: no network, no account.
public sealed class ProblemReportSmtpTests
{
    private static readonly byte[] Log = "first\nsecond\r\nthird é"u8.ToArray();
    private static readonly byte[] Picture = [0x89, 0x50, 0x4E, 0x47, 0x00, 0xFF];

    [Fact]
    public async Task A_report_arrives_as_text_with_its_header_and_every_file_byte_for_byte()
    {
        var report = Report();

        var message = await DeliverAsync(ProblemReportMail.Of(report, "reports@author.example"));
        var attachments = message.Attachments.Cast<MimePart>().ToList();

        Assert.Equal("multipart/mixed", message.Body!.ContentType.MimeType);
        Assert.Equal("reports@author.example", Assert.Single(message.To.Mailboxes).Address);
        Assert.Equal($"[PowerLoom report] Ünïcode title ({ProblemReportMail.ReferenceOf(report.Id)})", message.Subject);
        Assert.Equal("1", message.Headers["X-PowerLoom-Report"]);
        Assert.Equal("Fields\nand more", message.TextBody!.ReplaceLineEndings("\n").TrimEnd('\n'));
        Assert.Equal(["board.png", "run é.log", "report.json"], attachments.Select(part => part.FileName));
        Assert.Equal(["image/png", "text/plain", "application/json"], attachments.Select(part => part.ContentType.MimeType));
        Assert.Equal([Picture, Log, "{\"a\": 1}"u8.ToArray()], attachments.Select(BytesOf));
    }

    [Fact]
    public async Task A_mail_without_files_stays_a_plain_text_mail()
    {
        var message = await DeliverAsync(new OutgoingMail("me@example.com", "PowerLoom test mail", "Body"));

        Assert.Equal("text/plain", message.Body!.ContentType.MimeType);
        Assert.Null(message.Headers["X-PowerLoom-Report"]);
    }

    [Theory]
    [InlineData("report-1@sender.example", "<report-1@sender.example>")]
    [InlineData(null, null)]
    public async Task A_reply_carries_the_threading_headers_of_the_mail_it_answers(string? inReplyTo, string? header)
    {
        var message = await DeliverAsync(new OutgoingMail("reporter@sender.example", "Re: Report", "Thanks.") { InReplyTo = inReplyTo });

        Assert.Equal(header, message.Headers["In-Reply-To"]);
        Assert.Equal(header, message.Headers["References"]);
    }

    private static SentProblemReport Report()
    {
        return new SentProblemReport
        {
            Id = Guid.CreateVersion7(),
            Title = "Ünïcode title",
            MailText = "Fields\nand more",
            ReportJson = "{\"a\": 1}",
            Files =
            [
                new SentProblemReportFile { Id = Guid.CreateVersion7(), Name = "run é.log", MediaType = "text/plain", Content = Log },
                new SentProblemReportFile { Id = Guid.CreateVersion7(), Name = "board.png", MediaType = "image/png", Content = Picture },
            ],
        };
    }

    // The wire format is tested against a server without TLS on this machine; the real sender never sends the password unencrypted.
    private sealed class PlainTextMailSender : MailKitMailSender
    {
        protected override SecureSocketOptions SocketOptionsOf(MailboxConnection mailbox) => SecureSocketOptions.None;
    }

    private static byte[] BytesOf(MimePart part)
    {
        using var stream = new MemoryStream();

        part.Content!.DecodeTo(stream);

        return stream.ToArray();
    }

    private static async Task<MimeMessage> DeliverAsync(OutgoingMail mail)
    {
        using var listener = new TcpListener(IPAddress.Loopback, 0);

        listener.Start();

        var mailbox = new MailboxConnection { Name = "Test", Kind = MailboxKinds.Imap, Account = "me@example.com", ImapUser = "me@example.com", ImapPassword = "secret", SmtpHost = "127.0.0.1", SmtpPort = ((IPEndPoint)listener.LocalEndpoint).Port };
        var received = AcceptOneMailAsync(listener);

        var sent = await new PlainTextMailSender().SendAsync(mailbox, mail, CancellationToken.None);

        Assert.True(sent.Ok, sent.Detail);

        return MimeMessage.Load(new MemoryStream(Encoding.Latin1.GetBytes(await received.WaitAsync(TimeSpan.FromSeconds(10)))));
    }

    // Just enough SMTP for one signed-in delivery; returns the mail as it came over the wire.
    private static async Task<string> AcceptOneMailAsync(TcpListener listener)
    {
        using var client = await listener.AcceptTcpClientAsync();
        var stream = client.GetStream();
        var reader = new StreamReader(stream, Encoding.Latin1);
        var data = new StringBuilder();
        var command = "";

        await ReplyAsync(stream, "220 test ESMTP ready");

        while (!command.StartsWith("DATA", StringComparison.OrdinalIgnoreCase))
        {
            command = await reader.ReadLineAsync() ?? throw new IOException("The client hung up before DATA.");
            await ReplyAsync(stream, AnswerTo(command));
        }

        await ReadDataAsync(reader, data);
        await ReplyAsync(stream, "250 accepted");
        await reader.ReadLineAsync();
        await ReplyAsync(stream, "221 bye");

        return data.ToString();
    }

    private static string AnswerTo(string command)
    {
        if (command.StartsWith("EHLO", StringComparison.OrdinalIgnoreCase))
            return "250-test\r\n250 AUTH PLAIN";

        if (command.StartsWith("AUTH", StringComparison.OrdinalIgnoreCase))
            return "235 signed in";

        return command.StartsWith("DATA", StringComparison.OrdinalIgnoreCase) ? "354 go ahead" : "250 ok";
    }

    // The mail ends at a line holding one dot; a line starting with a dot travels with one more.
    private static async Task ReadDataAsync(StreamReader reader, StringBuilder data)
    {
        var line = await reader.ReadLineAsync();

        while (line is not null && line != ".")
        {
            data.Append(line.StartsWith('.') ? line[1..] : line).Append("\r\n");
            line = await reader.ReadLineAsync();
        }
    }

    private static Task ReplyAsync(Stream stream, string reply) => stream.WriteAsync(Encoding.ASCII.GetBytes(reply + "\r\n")).AsTask();
}
