using System.Net;
using Alba;
using PowerLoom.Features.Docs.Facts;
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

    public static string ReplyPath(Guid id) => $"{ReportPath(id)}/reply";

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
        var approved = await host.Host.Scenario(scenario =>
        {
            scenario.Post.Json(new ApproveReportRequest(record, reply)).ToUrl(ApprovePath(id));
            AsPerson(scenario);
        });

        return approved.ReadAsJson<ApprovedReport>()!;
    }

    public async Task<SentReportReply> ReplyAsync(Guid id, string reply)
    {
        var sent = await host.Host.Scenario(scenario =>
        {
            scenario.Post.Json(new SendReportReplyRequest(reply)).ToUrl(ReplyPath(id));
            AsPerson(scenario);
        });

        return sent.ReadAsJson<SentReportReply>()!;
    }

    public Task ReplyRefusedAsync(Guid id, string reply, HttpStatusCode status)
    {
        return host.Host.Scenario(scenario =>
        {
            scenario.Post.Json(new SendReportReplyRequest(reply)).ToUrl(ReplyPath(id));
            AsPerson(scenario);
            scenario.StatusCodeShouldBe(status);
        });
    }

    // A decision sent with the service token but for another actor, or for none.
    public Task DecideAsActorAsync(string url, string? actor)
    {
        return host.Host.Scenario(scenario =>
        {
            scenario.Post.Json(new ApproveReportRequest(Issue(), "Thanks.")).ToUrl(url);

            if (actor is not null)
                scenario.WithRequestHeader(FactProposalGuard.ActorHeader, actor);

            scenario.StatusCodeShouldBe(HttpStatusCode.Forbidden);
        });
    }

    public Task ApproveRefusedAsync(Guid id, ReportProposal? record, HttpStatusCode status, string? reply = null)
    {
        return host.Host.Scenario(scenario =>
        {
            scenario.Post.Json(new ApproveReportRequest(record, reply)).ToUrl(ApprovePath(id));
            AsPerson(scenario);
            scenario.StatusCodeShouldBe(status);
        });
    }

    public Task DismissAsync(Guid id, HttpStatusCode status = HttpStatusCode.NoContent)
    {
        return host.Host.Scenario(scenario =>
        {
            scenario.Post.Url(DismissPath(id));
            AsPerson(scenario);
            scenario.StatusCodeShouldBe(status);
        });
    }

    private static void AsPerson(Scenario scenario)
    {
        scenario.WithRequestHeader(FactProposalGuard.ActorHeader, FactProposalGuard.Person);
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
