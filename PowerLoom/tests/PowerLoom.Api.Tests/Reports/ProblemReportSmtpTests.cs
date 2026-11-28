using System.Text;
using MimeKit;
using PowerLoom.Api.Tests.Mail;
using PowerLoom.MailIntegration.Client.Models;
using PowerLoom.MailIntegration.Features.Reports;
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

    private static byte[] BytesOf(MimePart part)
    {
        using var stream = new MemoryStream();

        part.Content!.DecodeTo(stream);

        return stream.ToArray();
    }

    private static async Task<MimeMessage> DeliverAsync(OutgoingMail mail)
    {
        using var server = new FakeSmtpServer();

        var sent = await new PlainTextMailSender().SendAsync(server.Mailbox, mail, CancellationToken.None);

        Assert.True(sent.Ok, sent.Detail);

        return MimeMessage.Load(new MemoryStream(Encoding.Latin1.GetBytes(await server.Received.WaitAsync(TimeSpan.FromSeconds(10)))));
    }
}
