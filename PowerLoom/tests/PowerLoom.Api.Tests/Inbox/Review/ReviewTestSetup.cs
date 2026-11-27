using System.Net;
using Alba;
using PowerLoom.MailIntegration.Features.Inbox.Review.Models;

namespace PowerLoom.Api.Tests.Inbox.Review;

// What the review tests share: a report received through the flow's mailbox, the review calls and the fakes they reach.
internal sealed class ReviewTestSetup(PowerLoomHost host)
{
    public const string ListPath = "/api/problem-reports/received";

    public ReceiverTestSetup Receiver { get; } = new(host);

    public static string ReportPath(Guid id) => $"{ListPath}/{id}";

    public static string ApprovePath(Guid id) => $"{ReportPath(id)}/approve";

    public static string DismissPath(Guid id) => $"{ReportPath(id)}/dismiss";

    public static ReportProposal Issue(string title = "The board stays empty") => new(ReportRecordTypes.Issue, title, "The board shows no tasks.");

    public async Task StartAsync()
    {
        await Receiver.StartAsync();
        await Receiver.ChooseProjectAsync();
    }

    // A report as the flow's mailbox receives it, ready to be approved.
    public Task<Guid> ReceiveAsync(params (string Name, string Type, byte[] Content)[] files) => Receiver.ReceiveReportAsync(files);

    public async Task<ApprovedReport> ApproveAsync(Guid id, ReportProposal record, string? reply = null)
    {
        var approved = await host.Host.PostJson(new ApproveReportRequest(record, reply), ApprovePath(id)).Receive<ApprovedReport>();

        return approved!;
    }

    public Task ApproveRefusedAsync(Guid id, ReportProposal? record, HttpStatusCode status)
    {
        return host.Host.Scenario(scenario =>
        {
            scenario.Post.Json(new ApproveReportRequest(record)).ToUrl(ApprovePath(id));
            scenario.StatusCodeShouldBe(status);
        });
    }

    public Task DismissAsync(Guid id, HttpStatusCode status = HttpStatusCode.NoContent)
    {
        return host.Host.Scenario(scenario =>
        {
            scenario.Post.Url(DismissPath(id));
            scenario.StatusCodeShouldBe(status);
        });
    }

    public Task GetRefusedAsync(string url, HttpStatusCode status)
    {
        return host.Host.Scenario(scenario =>
        {
            scenario.Get.Url(url);
            scenario.StatusCodeShouldBe(status);
        });
    }
}
