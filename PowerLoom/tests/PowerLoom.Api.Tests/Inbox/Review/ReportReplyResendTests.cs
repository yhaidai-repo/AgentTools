using System.Net;
using Alba;
using Microsoft.EntityFrameworkCore;
using PowerLoom.MailIntegration.Features.Inbox.Review;
using PowerLoom.MailIntegration.Features.Inbox.Review.Models;
using PowerLoom.Persistence.Entities;

namespace PowerLoom.Api.Tests.Inbox.Review;

[Collection(PowerLoomCollection.Name)]
public sealed class ReportReplyResendTests(PowerLoomHost host) : IAsyncLifetime
{
    private readonly ReviewTestSetup _setup = new(host);

    private ReceiverTestSetup Receiver => _setup.Receiver;

    public Task InitializeAsync() => _setup.StartAsync();

    public Task DisposeAsync() => Receiver.ResetAsync();

    [Fact]
    public async Task A_reply_that_failed_is_sent_again_once_under_the_report_mails_thread()
    {
        var id = await ApprovedWithoutReplySentAsync();

        var sent = await _setup.ReplyAsync(id, "  Thanks again.  ");

        var row = await Receiver.RowAsync(id);
        var mail = Receiver.Servers.Sent.Last();

        Assert.Equal(new SentReportReply(true, null), sent);
        Assert.Equal((ReportMails.Sender, "Thanks again.", row.MessageId), (mail.To, mail.Text, mail.InReplyTo));
        Assert.Equal(("approved", "Thanks again.", (DateTime?)null), (row.Status, row.ReplyText, row.ReplySendingAt));
        Assert.NotNull(row.RepliedAt);
        await _setup.ReplyRefusedAsync(id, "Once more.", HttpStatusCode.Conflict);
        Assert.Equal(2, Receiver.Servers.Sent.Count);
    }

    [Fact]
    public async Task A_resend_that_fails_can_be_tried_again()
    {
        var id = await ApprovedWithoutReplySentAsync();

        Receiver.Servers.SendFailure = "SMTP is down.";

        var sent = await _setup.ReplyAsync(id, "Thanks.");
        var row = await Receiver.RowAsync(id);

        Assert.Equal(new SentReportReply(false, "SMTP is down."), sent);
        Assert.Equal(((DateTime?)null, (DateTime?)null), (row.RepliedAt, row.ReplySendingAt));

        Receiver.Servers.SendFailure = null;

        Assert.True((await _setup.ReplyAsync(id, "Thanks.")).Replied);
    }

    [Fact]
    public async Task Of_two_sends_at_once_one_goes_out()
    {
        var id = await ApprovedWithoutReplySentAsync();
        var gate = new TaskCompletionSource();

        Receiver.Servers.Sent.Clear();
        Receiver.Servers.SendGate = gate.Task;

        var first = _setup.ReplyAsync(id, "First.");

        await SendStartedAsync();
        await _setup.ReplyRefusedAsync(id, "Second.", HttpStatusCode.Conflict);
        await _setup.DismissAsync(id, HttpStatusCode.Conflict);
        gate.SetResult();

        Assert.True((await first).Replied);
        Assert.Equal("First.", Assert.Single(Receiver.Servers.Sent).Text);
    }

    [Fact]
    public async Task An_approvals_own_reply_cant_be_sent_twice_while_it_is_going_out()
    {
        var id = await _setup.ReceiveAsync();
        var gate = new TaskCompletionSource();

        Receiver.Servers.SendGate = gate.Task;

        var approval = _setup.ApproveAsync(id, ReviewTestSetup.Issue(), "Thanks.");

        await SendStartedAsync();
        await _setup.ReplyRefusedAsync(id, "Thanks.", HttpStatusCode.Conflict);
        gate.SetResult();

        Assert.True((await approval).Replied);
        Assert.Single(Receiver.Servers.Sent);
    }

    [Fact]
    public async Task A_claim_left_by_a_stopped_process_is_taken_over()
    {
        var id = await ApprovedWithoutReplySentAsync();
        DateTime? abandoned = DateTime.UtcNow - ReportReplyDelivery.ClaimKept - TimeSpan.FromMinutes(1);

        await Receiver.WithDbAsync(db => db.Set<ReceivedProblemReport>().Where(row => row.Id == id).ExecuteUpdateAsync(set => set.SetProperty(row => row.ReplySendingAt, abandoned)));

        Assert.True((await _setup.ReplyAsync(id, "Thanks.")).Replied);
    }

    [Fact]
    public async Task A_report_whose_reply_never_went_out_can_be_dismissed_keeping_its_record_and_takes_no_reply_after()
    {
        var id = await ApprovedWithoutReplySentAsync();

        Receiver.Servers.Sent.Clear();

        await _setup.DismissAsync(id);

        var row = await Receiver.RowAsync(id);

        Assert.Equal(("dismissed", "OQ-007", (DateTime?)null), (row.Status, row.RecordRef, row.RepliedAt));
        Assert.NotNull(row.DismissedAt);
        await _setup.ReplyRefusedAsync(id, "Thanks.", HttpStatusCode.Conflict);
        Assert.Empty(Receiver.Servers.Sent);
    }

    [Fact]
    public async Task A_report_with_a_claim_left_by_a_stopped_process_can_be_dismissed()
    {
        var id = await ApprovedWithoutReplySentAsync();
        DateTime? abandoned = DateTime.UtcNow - ReportReplyDelivery.ClaimKept - TimeSpan.FromMinutes(1);

        await Receiver.WithDbAsync(db => db.Set<ReceivedProblemReport>().Where(row => row.Id == id).ExecuteUpdateAsync(set => set.SetProperty(row => row.ReplySendingAt, abandoned)));
        await _setup.DismissAsync(id);

        var row = await Receiver.RowAsync(id);

        Assert.Equal(("dismissed", (DateTime?)null), (row.Status, row.ReplySendingAt));
    }

    [Fact]
    public async Task A_report_approved_without_a_reply_is_settled_and_takes_neither_a_reply_nor_a_dismissal()
    {
        var id = await _setup.ReceiveAsync();

        await _setup.ApproveAsync(id, ReviewTestSetup.Issue());

        await _setup.ReplyRefusedAsync(id, "Thanks.", HttpStatusCode.Conflict);
        await _setup.DismissAsync(id, HttpStatusCode.Conflict);

        var row = await Receiver.RowAsync(id);

        Assert.Equal(("approved", (DateTime?)null, (DateTime?)null), (row.Status, row.RepliedAt, row.ReplySendingAt));
        Assert.NotNull(row.ReplySkippedAt);
        Assert.NotNull((await DetailAsync(id)).ReplySkippedAt);
        Assert.Empty(Receiver.Servers.Sent);
    }

    [Fact]
    public async Task An_approval_whose_reply_failed_is_not_marked_as_without_a_reply()
    {
        var id = await ApprovedWithoutReplySentAsync();

        Assert.Null((await Receiver.RowAsync(id)).ReplySkippedAt);
    }

    [Fact]
    public async Task Only_an_approved_report_with_a_text_takes_a_reply()
    {
        var id = await _setup.ReceiveAsync();

        await _setup.ReplyRefusedAsync(id, "Thanks.", HttpStatusCode.Conflict);
        await _setup.ReplyRefusedAsync(id, "  ", HttpStatusCode.BadRequest);
        await _setup.ReplyRefusedAsync(Guid.CreateVersion7(), "Thanks.", HttpStatusCode.NotFound);
        await _setup.DismissAsync(id);
        await _setup.ReplyRefusedAsync(id, "Thanks.", HttpStatusCode.Conflict);
        Assert.Empty(Receiver.Servers.Sent);
    }

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("agent:report-desk")]
    [InlineData("chat")]
    public async Task Only_a_person_approves_dismisses_or_replies(string? actor)
    {
        var id = await _setup.ReceiveAsync();

        await _setup.DecideAsActorAsync(ReviewTestSetup.ApprovePath(id), actor);
        await _setup.DecideAsActorAsync(ReviewTestSetup.DismissPath(id), actor);
        await _setup.DecideAsActorAsync(ReviewTestSetup.ReplyPath(id), actor);

        Assert.Equal("received", (await Receiver.RowAsync(id)).Status);
        Assert.Empty(Receiver.Capture.Added);
        Assert.Empty(Receiver.Servers.Sent);
    }

    private async Task<ReceivedReportDetail> DetailAsync(Guid id)
    {
        var detail = await host.Host.GetAsJson<ReceivedReportDetail>(ReviewTestSetup.ReportPath(id));

        return detail!;
    }

    private async Task<Guid> ApprovedWithoutReplySentAsync()
    {
        var id = await _setup.ReceiveAsync();

        Receiver.Servers.SendFailure = "SMTP refused the sign-in.";
        await _setup.ApproveAsync(id, ReviewTestSetup.Issue(), "Thanks.");
        Receiver.Servers.SendFailure = null;

        return id;
    }

    private async Task SendStartedAsync()
    {
        var deadline = DateTime.UtcNow.AddSeconds(30);

        while (Receiver.Servers.Sent.Count == 0 && DateTime.UtcNow < deadline)
        {
            await Task.Delay(50);
        }

        Assert.NotEmpty(Receiver.Servers.Sent);
    }
}
