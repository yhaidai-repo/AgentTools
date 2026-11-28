using System.Net;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using PowerLoom.Api.Tests.Probes;
using PowerLoom.Infrastructure.Scheduling;
using PowerLoom.MailIntegration.Features.Inbox.Review;
using PowerLoom.Persistence.Entities;
using PowerLoom.Persistence.Enums;

namespace PowerLoom.Api.Tests.Inbox.Review;

// What a decision leaves behind: the report desk task closed, and an approval cut off given back.
[Collection(PowerLoomCollection.Name)]
public sealed class ReportSettlementTests(PowerLoomHost host) : IAsyncLifetime
{
    private readonly ReviewTestSetup _setup = new(host);

    private ReceiverTestSetup Receiver => _setup.Receiver;

    public Task InitializeAsync() => _setup.StartAsync();

    public Task DisposeAsync() => Receiver.ResetAsync();

    [Theory]
    [InlineData(ItemStatus.Open)]
    [InlineData(ItemStatus.Blocked)]
    public async Task An_approval_finishes_the_waiting_report_desk_task_and_its_execution(ItemStatus waiting)
    {
        var (id, taskId) = await ReceivedWithTaskAsync(waiting);

        await _setup.ApproveAsync(id, ReviewTestSetup.Issue());

        Assert.Equal(ItemStatus.Done, (await Receiver.TaskAsync(taskId)).Status);
        Assert.Equal("done", (await Receiver.ExecutionOfAsync(taskId)).Status);
    }

    [Theory]
    [InlineData(ItemStatus.Open)]
    [InlineData(ItemStatus.Blocked)]
    public async Task A_dismissal_cancels_the_waiting_report_desk_task_and_its_execution(ItemStatus waiting)
    {
        var (id, taskId) = await ReceivedWithTaskAsync(waiting);

        await _setup.DismissAsync(id);

        Assert.Equal(ItemStatus.Cancelled, (await Receiver.TaskAsync(taskId)).Status);
        Assert.Equal("cancelled", (await Receiver.ExecutionOfAsync(taskId)).Status);
        Assert.NotNull((await Receiver.RowAsync(id)).DismissedAt);
    }

    [Theory]
    [InlineData(ItemStatus.InProgress)]
    [InlineData(ItemStatus.Done)]
    public async Task A_running_or_finished_task_is_left_as_it_is(ItemStatus status)
    {
        var (id, taskId) = await ReceivedWithTaskAsync(status);

        await _setup.ApproveAsync(id, ReviewTestSetup.Issue());

        Assert.Equal(status, (await Receiver.TaskAsync(taskId)).Status);
    }

    [Fact]
    public async Task A_refused_record_leaves_the_task_waiting()
    {
        var (id, taskId) = await ReceivedWithTaskAsync(ItemStatus.Open);

        await _setup.ApproveRefusedAsync(id, ReviewTestSetup.Issue("reject: no such project"), HttpStatusCode.BadRequest);

        Assert.Equal(ItemStatus.Open, (await Receiver.TaskAsync(taskId)).Status);
        Assert.Null((await Receiver.RowAsync(id)).ApprovingAt);
    }

    [Fact]
    public async Task An_approval_cut_off_goes_back_to_the_status_it_came_from_after_the_allowed_time()
    {
        var received = await _setup.ReceiveAsync();
        var proposed = await _setup.ReceiveAsync();
        var atWork = await _setup.ReceiveAsync();
        var stuck = StuckApprovalRecovery.ApprovalAllowed + TimeSpan.FromMinutes(1);

        await Receiver.ProposeAsync(proposed, """{"type":"issue"}""");
        await LeaveApprovingAsync(received, stuck);
        await LeaveApprovingAsync(proposed, stuck);
        await LeaveApprovingAsync(atWork, TimeSpan.FromMinutes(1));

        await _setup.ApproveRefusedAsync(received, ReviewTestSetup.Issue(), HttpStatusCode.Conflict);
        await _setup.DismissAsync(received, HttpStatusCode.Conflict);
        await RecoverAsync();

        Assert.Equal(("received", (DateTime?)null), await StateOfAsync(received));
        Assert.Equal(("proposed", (DateTime?)null), await StateOfAsync(proposed));
        Assert.Equal("approving", (await Receiver.RowAsync(atWork)).Status);
        await _setup.ApproveAsync(received, ReviewTestSetup.Issue());
    }

    [Fact]
    public async Task A_late_approval_of_a_report_taken_back_and_dismissed_changes_nothing_and_mails_nothing()
    {
        var (id, taskId) = await ReceivedWithTaskAsync(ItemStatus.Open);
        var gate = new TaskCompletionSource();

        Receiver.Capture.AddGate = gate.Task;

        var late = _setup.ApproveRefusedAsync(id, ReviewTestSetup.Issue(), HttpStatusCode.Conflict, "Thanks.");

        await RecordWriteStartedAsync();
        await RecoverAfterTheAllowedTimeAsync();
        await _setup.DismissAsync(id);
        gate.SetResult();
        await late;

        var row = await Receiver.RowAsync(id);

        Assert.Equal(("dismissed", (string?)null, (string?)null), (row.Status, row.RecordRef, row.ReplyText));
        Assert.Equal(((DateTime?)null, (DateTime?)null, (DateTime?)null), (row.RepliedAt, row.ReplySendingAt, row.ReplySkippedAt));
        Assert.Equal(ItemStatus.Cancelled, (await Receiver.TaskAsync(taskId)).Status);
        Assert.Empty(Receiver.Servers.Sent);
    }

    [Theory]
    [InlineData("The board stays empty", HttpStatusCode.Conflict)]
    [InlineData("reject: no such project", HttpStatusCode.BadRequest)]
    public async Task A_late_approval_leaves_another_approvals_claim_alone(string title, HttpStatusCode answer)
    {
        var id = await _setup.ReceiveAsync();
        var gate = new TaskCompletionSource();

        Receiver.Capture.AddGate = gate.Task;

        var late = _setup.ApproveRefusedAsync(id, ReviewTestSetup.Issue(title), answer, "Thanks.");

        await RecordWriteStartedAsync();
        await LeaveApprovingAsync(id, TimeSpan.Zero);

        var other = (await Receiver.RowAsync(id)).ApprovingAt;

        gate.SetResult();
        await late;

        Assert.Equal(("approving", other), await StateOfAsync(id));
        Assert.Empty(Receiver.Servers.Sent);
    }

    [Theory]
    [InlineData(true)]
    [InlineData(false)]
    public async Task A_task_that_cant_be_closed_fails_neither_the_decision_nor_the_reply(bool approves)
    {
        var (id, taskId) = await ReceivedWithTaskAsync(ItemStatus.Open);

        await RefuseTaskUpdatesAsync();

        try
        {
            if (approves)
                Assert.True((await _setup.ApproveAsync(id, ReviewTestSetup.Issue(), "Thanks.")).Replied);
            else
                await _setup.DismissAsync(id);
        }
        finally
        {
            await AllowTaskUpdatesAsync();
        }

        var row = await Receiver.RowAsync(id);

        Assert.Equal(approves ? "approved" : "dismissed", row.Status);
        Assert.Null(row.ReplySendingAt);
        Assert.Equal(ItemStatus.Open, (await Receiver.TaskAsync(taskId)).Status);
    }

    [Fact]
    public async Task The_recovery_is_on_the_schedule()
    {
        var source = host.Host.Services.GetServices<ICronSource>().OfType<StuckApprovalCronSource>().Single();

        var entry = Assert.Single(await source.EntriesAsync(CancellationToken.None));

        Assert.IsType<RecoverStuckApprovals>(entry.Message);
    }

    private async Task<(Guid Id, string TaskId)> ReceivedWithTaskAsync(ItemStatus status)
    {
        var id = await _setup.ReceiveAsync();
        var taskId = (await Receiver.RowAsync(id)).TaskId!;

        await Receiver.WithDbAsync(db => db.LocalItems.Where(item => item.Id == taskId).ExecuteUpdateAsync(set => set.SetProperty(item => item.Status, status)));

        return (id, taskId);
    }

    private Task LeaveApprovingAsync(Guid id, TimeSpan ago)
    {
        DateTime? claimedAt = DateTime.UtcNow - ago;

        return Receiver.WithDbAsync(db => db.Set<ReceivedProblemReport>().Where(row => row.Id == id).ExecuteUpdateAsync(set => set
            .SetProperty(row => row.Status, ReceivedProblemReport.ApprovingStatus)
            .SetProperty(row => row.ApprovingAt, claimedAt)));
    }

    private async Task RecordWriteStartedAsync()
    {
        var deadline = DateTime.UtcNow.AddSeconds(30);

        while (Receiver.Capture.Added.Count == 0 && DateTime.UtcNow < deadline)
        {
            await Task.Delay(50);
        }

        Assert.NotEmpty(Receiver.Capture.Added);
    }

    private async Task RecoverAfterTheAllowedTimeAsync()
    {
        var clock = host.Host.Services.GetRequiredService<TestClock>();

        clock.HeldAt = DateTimeOffset.UtcNow + StuckApprovalRecovery.ApprovalAllowed + TimeSpan.FromMinutes(1);

        try
        {
            await RecoverAsync();
        }
        finally
        {
            clock.HeldAt = null;
        }
    }

    // The database refuses every change of an item until allowed again: a close that fails.
    private Task RefuseTaskUpdatesAsync()
    {
        return Receiver.WithDbAsync(db => db.Database.ExecuteSqlRawAsync("""
            create function test_refuse_item_update() returns trigger language plpgsql as $$ begin raise exception 'item updates are refused'; end $$;
            create trigger test_refuse_item_update before update on local_item for each row execute function test_refuse_item_update();
            """));
    }

    private Task AllowTaskUpdatesAsync()
    {
        return Receiver.WithDbAsync(db => db.Database.ExecuteSqlRawAsync("""
            drop trigger test_refuse_item_update on local_item;
            drop function test_refuse_item_update();
            """));
    }

    private async Task RecoverAsync()
    {
        using var scope = host.Host.Services.CreateScope();

        await scope.ServiceProvider.GetRequiredService<StuckApprovalRecovery>().RecoverAsync(CancellationToken.None);
    }

    private async Task<(string Status, DateTime? ApprovingAt)> StateOfAsync(Guid id)
    {
        var row = await Receiver.RowAsync(id);

        return (row.Status, row.ApprovingAt);
    }
}
