using System.Text.Json;
using Microsoft.Extensions.DependencyInjection;
using PowerLoom.MailIntegration.Features.Inbox;
using PowerLoom.MailIntegration.Features.Inbox.Models;
using PowerLoom.MailIntegration.Features.Reports;
using PowerLoom.MailIntegration.Features.Reports.Models;
using PowerLoom.Persistence.Entities;

namespace PowerLoom.Api.Tests.Inbox;

// Two intakes that both found the mail and the report new: the second insert meets the first one's rows.
[Collection(PowerLoomCollection.Name)]
public sealed class ReceivedReportRecordsTests(PowerLoomHost host) : IAsyncLifetime
{
    private readonly ReceiverTestSetup _setup = new(host);

    public Task InitializeAsync() => _setup.StartAsync();

    public Task DisposeAsync() => _setup.ResetAsync();

    [Fact]
    public async Task A_report_or_mail_stored_meanwhile_is_not_stored_again_and_the_context_still_saves()
    {
        var reportId = Guid.CreateVersion7();
        using var first = host.Host.Services.CreateScope();
        using var second = host.Host.Services.CreateScope();
        var firstRecords = first.ServiceProvider.GetRequiredService<ReceivedReportRecords>();
        var secondRecords = second.ServiceProvider.GetRequiredService<ReceivedReportRecords>();

        var stored = await firstRecords.ReceiveAsync(Mail("first@sender.example"), Report(reportId), CancellationToken.None);
        var sameReport = await secondRecords.ReceiveAsync(Mail("second@sender.example"), Report(reportId), CancellationToken.None);
        var sameMail = await secondRecords.ReceiveAsync(Mail("first@sender.example"), Report(Guid.CreateVersion7()), CancellationToken.None);
        var sameMailRefused = await secondRecords.RefuseAsync(Mail("first@sender.example"), "Refused.", CancellationToken.None);
        var refusedAfterwards = await secondRecords.RefuseAsync(Mail("second@sender.example"), "Refused.", CancellationToken.None);

        Assert.Equal(reportId, stored);
        Assert.Equal(((Guid?)null, (Guid?)null, (Guid?)null), (sameReport, sameMail, sameMailRefused));
        Assert.NotNull(refusedAfterwards);

        var rows = await _setup.ReceivedAsync();

        Assert.Equal(["first@sender.example", "second@sender.example"], rows.Select(row => row.MessageId).Order());
        Assert.Single(rows.SelectMany(row => row.Files));
    }

    private static ReceivedMail Mail(string messageId) => new(messageId, ReportMails.Sender, "A report", DateTime.UtcNow);

    private static AcceptedReport Report(Guid reportId)
    {
        var document = JsonSerializer.Deserialize<ProblemReportDocument>(ReportMails.Json(ReportMails.Document(reportId)), ProblemReportJson.Options)!;
        var file = new ReceivedProblemReportFile { Id = Guid.CreateVersion7(), Name = "screen.png", MediaType = "image/png", Content = ReportMails.Png };

        return new AcceptedReport(ReportMails.Sender, document, [file]);
    }
}
