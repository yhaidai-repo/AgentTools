using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using PowerLoom.Features.Cleanup;
using PowerLoom.Features.Cleanup.Models;
using PowerLoom.MailIntegration.Features.Inbox.Review;
using PowerLoom.Persistence.Entities;

namespace PowerLoom.Api.Tests.Inbox.Review;

[Collection(PowerLoomCollection.Name)]
public sealed class ReceivedReportCleanerTests(PowerLoomHost host) : IAsyncLifetime
{
    private const int KeptDays = 30;

    private static readonly TimeSpan Past = TimeSpan.FromDays(KeptDays + 1);
    private static readonly TimeSpan Recent = TimeSpan.FromDays(KeptDays - 1);

    private readonly ReviewTestSetup _setup = new(host);

    private ReceiverTestSetup Receiver => _setup.Receiver;

    public Task InitializeAsync() => _setup.StartAsync();

    public Task DisposeAsync() => Receiver.ResetAsync();

    [Fact]
    public async Task Settled_reports_past_the_keep_period_go_with_their_files_and_waiting_and_newer_ones_stay()
    {
        var replied = await ReportAsync(ReceivedProblemReport.ApprovedStatus, Past, repliedAgo: Past);
        var dismissed = await ReportAsync(ReceivedProblemReport.DismissedStatus, Past, dismissedAgo: Past);
        var refused = await ReportAsync(ReceivedProblemReport.RefusedStatus, Past);
        var waiting = await ReportAsync(ReceivedProblemReport.ReceivedStatus, Past);
        var proposed = await ReportAsync(ReceivedProblemReport.ProposedStatus, Past);
        var approving = await ReportAsync(ReceivedProblemReport.ApprovingStatus, Past);
        var unanswered = await ReportAsync(ReceivedProblemReport.ApprovedStatus, Past);
        var justReplied = await ReportAsync(ReceivedProblemReport.ApprovedStatus, Past, repliedAgo: Recent);
        var justDismissed = await ReportAsync(ReceivedProblemReport.DismissedStatus, Past, dismissedAgo: Recent);

        var result = await CleanAsync(dryRun: false);
        var left = await Receiver.ReceivedAsync();

        Assert.Equal(3, result.Actions.Count);
        Assert.All(result.Actions, action => Assert.True(action.Deleted));
        Assert.Equal(3 * ReportMails.Png.Length, result.Actions.Sum(action => action.Bytes));
        Assert.Equal(new[] { waiting, proposed, approving, unanswered, justReplied, justDismissed }.Order(), left.Select(report => report.Id).Order());
        Assert.Equal(left.Count, await Receiver.WithDbAsync(db => db.Set<ReceivedProblemReportFile>().CountAsync()));
        Assert.DoesNotContain(left, report => report.Id == replied || report.Id == dismissed || report.Id == refused);
    }

    // User decision 2026-11-28: an approved report whose reply never went out is kept, however old.
    [Fact]
    public async Task An_approved_report_whose_reply_never_went_out_stays_until_the_reply_is_sent_or_it_is_dismissed()
    {
        var failed = await _setup.ReceiveAsync();
        var dropped = await _setup.ReceiveAsync();

        Receiver.Servers.SendFailure = "SMTP is down.";
        await _setup.ApproveAsync(failed, ReviewTestSetup.Issue(), "Thanks.");
        await _setup.ApproveAsync(dropped, ReviewTestSetup.Issue(), "Thanks.");
        Receiver.Servers.SendFailure = null;
        await AgeAsync(failed, TimeSpan.FromDays(3650));
        await AgeAsync(dropped, TimeSpan.FromDays(3650));

        Assert.Empty((await CleanAsync(dryRun: false)).Actions);
        Assert.Equal(2, (await Receiver.ReceivedAsync()).Count);

        await _setup.ReplyAsync(failed, "Thanks.");

        Assert.Empty((await CleanAsync(dryRun: false)).Actions);

        await Receiver.WithDbAsync(db => db.Set<ReceivedProblemReport>().Where(row => row.Id == failed).ExecuteUpdateAsync(set => set.SetProperty(row => row.RepliedAt, DateTime.UtcNow - Past)));

        Assert.Single((await CleanAsync(dryRun: false)).Actions);
        Assert.Equal(dropped, Assert.Single(await Receiver.ReceivedAsync()).Id);

        await _setup.DismissAsync(dropped);

        Assert.Empty((await CleanAsync(dryRun: false)).Actions);

        await Receiver.WithDbAsync(db => db.Set<ReceivedProblemReport>().Where(row => row.Id == dropped).ExecuteUpdateAsync(set => set.SetProperty(row => row.DismissedAt, DateTime.UtcNow - Past)));

        Assert.Single((await CleanAsync(dryRun: false)).Actions);
        Assert.Empty(await Receiver.ReceivedAsync());
    }

    [Fact]
    public async Task A_report_approved_without_a_reply_goes_once_the_keep_period_after_its_approval_has_passed()
    {
        var id = await _setup.ReceiveAsync();

        await _setup.ApproveAsync(id, ReviewTestSetup.Issue());
        await AgeAsync(id, TimeSpan.FromDays(3650));

        Assert.Empty((await CleanAsync(dryRun: false)).Actions);

        await Receiver.WithDbAsync(db => db.Set<ReceivedProblemReport>().Where(row => row.Id == id).ExecuteUpdateAsync(set => set.SetProperty(row => row.ReplySkippedAt, DateTime.UtcNow - Past)));

        Assert.True(Assert.Single((await CleanAsync(dryRun: false)).Actions).Deleted);
        Assert.Empty(await Receiver.ReceivedAsync());
    }

    [Fact]
    public async Task A_run_removes_the_oldest_up_to_the_cap_and_leaves_the_rest_for_the_next_run()
    {
        var cap = Receiver.ReceivingOptions.MaxRemovedPerCleanup;

        try
        {
            Receiver.ReceivingOptions.MaxRemovedPerCleanup = 2;

            var oldest = await ReportAsync(ReceivedProblemReport.DismissedStatus, Past + TimeSpan.FromDays(3), dismissedAgo: Past);
            var older = await ReportAsync(ReceivedProblemReport.RefusedStatus, Past + TimeSpan.FromDays(2));
            var newest = await ReportAsync(ReceivedProblemReport.DismissedStatus, Past + TimeSpan.FromDays(1), dismissedAgo: Past);

            var first = await CleanAsync(dryRun: false);

            Assert.Equal([$"received problem report {oldest}", $"received problem report {older}"], first.Actions.Select(action => action.Target));
            Assert.Equal(newest, Assert.Single(await Receiver.ReceivedAsync()).Id);
            Assert.Single((await CleanAsync(dryRun: false)).Actions);
            Assert.Empty(await Receiver.ReceivedAsync());
        }
        finally
        {
            Receiver.ReceivingOptions.MaxRemovedPerCleanup = cap;
        }
    }

    [Fact]
    public async Task A_dry_run_lists_the_report_and_keeps_it()
    {
        await ReportAsync(ReceivedProblemReport.DismissedStatus, Past, dismissedAgo: Past);

        var result = await CleanAsync(dryRun: true);

        Assert.False(Assert.Single(result.Actions).Deleted);
        Assert.Single(await Receiver.ReceivedAsync());
    }

    [Fact]
    public async Task Another_vault_s_cleanup_leaves_the_report_until_its_task_is_gone()
    {
        var id = await ReportAsync(ReceivedProblemReport.DismissedStatus, Past, dismissedAgo: Past);

        Assert.Empty((await CleanAsync(dryRun: false, vault: "another-vault")).Actions);

        await Receiver.WithDbAsync(db => db.Set<ReceivedProblemReport>().Where(row => row.Id == id).ExecuteUpdateAsync(set => set.SetProperty(row => row.TaskId, (string?)null)));

        Assert.Single((await CleanAsync(dryRun: false, vault: "another-vault")).Actions);
        Assert.Empty(await Receiver.ReceivedAsync());
    }

    [Fact]
    public async Task Zero_days_switches_the_store_off()
    {
        await ReportAsync(ReceivedProblemReport.DismissedStatus, Past, dismissedAgo: Past);

        var result = await CleanAsync(dryRun: false, days: 0);

        Assert.Empty(result.Actions);
        Assert.Single(await Receiver.ReceivedAsync());
    }

    [Fact]
    public async Task The_storage_of_a_vault_is_its_reports_files()
    {
        await ReportAsync(ReceivedProblemReport.ReceivedStatus, Recent);

        Assert.Equal(ReportMails.Png.Length, await MeasureAsync(PowerLoomHost.Vault));
        Assert.Equal(0, await MeasureAsync("another-vault"));
    }

    private async Task<long> MeasureAsync(string vault)
    {
        using var scope = host.Host.Services.CreateScope();
        var area = scope.ServiceProvider.GetServices<IStorageArea>().Single(found => found.Store == ReceivedProblemReportsCleaner.StoreName);

        return (await area.MeasureAsync(vault, CancellationToken.None)).Bytes;
    }

    private async Task<Guid> ReportAsync(string status, TimeSpan receivedAgo, TimeSpan? repliedAgo = null, TimeSpan? dismissedAgo = null)
    {
        var id = await _setup.ReceiveAsync(("screen.png", "image/png", ReportMails.Png));
        var now = DateTime.UtcNow;

        await Receiver.WithDbAsync(db => db.Set<ReceivedProblemReport>().Where(row => row.Id == id).ExecuteUpdateAsync(set => set
            .SetProperty(row => row.Status, status)
            .SetProperty(row => row.CreatedAt, now - receivedAgo)
            .SetProperty(row => row.RepliedAt, now - repliedAgo)
            .SetProperty(row => row.DismissedAt, now - dismissedAgo)));

        return id;
    }

    private Task AgeAsync(Guid id, TimeSpan ago)
    {
        var createdAt = DateTime.UtcNow - ago;

        return Receiver.WithDbAsync(db => db.Set<ReceivedProblemReport>().Where(row => row.Id == id).ExecuteUpdateAsync(set => set.SetProperty(row => row.CreatedAt, createdAt)));
    }

    // The cleaner the cleanup job gets, from the app's registrations.
    private async Task<CleanerResult> CleanAsync(bool dryRun, string vault = PowerLoomHost.Vault, int days = KeptDays)
    {
        using var scope = host.Host.Services.CreateScope();
        var cleaner = scope.ServiceProvider.GetServices<IArtefactCleaner>().Single(found => found.Store == ReceivedProblemReportsCleaner.StoreName);
        var context = new CleanupContext(vault, new CleanupSettings { DryRun = dryRun, ReceivedReportDays = days }, DateTimeOffset.UtcNow);

        return await cleaner.CleanAsync(context, CancellationToken.None);
    }
}
