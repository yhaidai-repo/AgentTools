using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Options;
using PowerLoom.Contracts;
using PowerLoom.MailIntegration;
using PowerLoom.MailIntegration.Client;
using PowerLoom.MailIntegration.Features.Connection;
using PowerLoom.MailIntegration.Features.Notifications;
using PowerLoom.MailIntegration.Features.Sync;
using PowerLoom.MailIntegration.Features.Sync.Models;
using PowerLoom.MailIntegration.Features.Trusted;
using PowerLoom.MailIntegration.Settings;
using PowerLoom.Persistence;

namespace PowerLoom.Api.Tests.Mail;

// The mail sync (plan AD): per connected mailbox, on the provider's cursor. The first run takes the mailbox's position now (the mail
// already there counts as seen), later runs handle each mail once, a mail that fails is tried again a limited number of times, a mailbox
// that changes or loses its cursor starts over, a mail over the size cap is set aside, and one broken or slow mailbox does not stop the
// others. Every kind of mailbox is a fake.
[Collection(PowerLoomCollection.Name)]
public sealed class MailSyncTests(PowerLoomHost host) : IAsyncLifetime
{
    private static readonly MailRules NoRules = new([], new LinkJob());

    private readonly MailTestKit _kit = new(host);

    public Task InitializeAsync() => _kit.SeedAgentAsync();

    public Task DisposeAsync() => _kit.CleanAsync();

    [Theory]
    [InlineData(MailboxKinds.Gmail)]
    [InlineData(MailboxKinds.Microsoft365)]
    [InlineData(MailboxKinds.Imap)]
    public async Task The_first_run_takes_the_position_now_so_existing_mail_counts_as_seen_and_nothing_fires_for_it(string kind)
    {
        var (connection, mailbox) = await _kit.ConnectAsync(kind);
        var flow = await _kit.SaveFlowAsync($"First run {kind}", new MailTriggerFilter(null, "invoice"));

        await _kit.TrustAsync("billing@vendor.test");
        mailbox.Add("Invoice from yesterday", "billing@vendor.test", "old", DateTimeOffset.UtcNow.AddMinutes(-10));
        await _kit.SyncAsync();

        var state = await _kit.StateAsync(connection.Id);

        Assert.Equal(0, mailbox.Fetches);
        Assert.Empty(await _kit.MessagesAsync(connection.Id));
        Assert.Empty(await _kit.EventsAsync());
        Assert.Equal(("1", connection.SyncIdentity), (state!.Cursor, state.Identity));

        var arrived = mailbox.Add("Invoice from today", "billing@vendor.test", "new", DateTimeOffset.UtcNow);

        await _kit.SyncAsync();

        var handled = Assert.Single(await _kit.MessagesAsync(connection.Id));

        Assert.Equal((arrived.MessageId, MailStatuses.Handled, 1), (handled.MessageId, handled.Status, mailbox.Fetches));
        Assert.Equal($"{connection.Id}:{arrived.MessageId}:{flow}", Assert.Single(await _kit.EventsAsync()).SubjectKey);
    }

    [Fact]
    public async Task A_mail_is_handled_once_however_often_the_mailbox_is_read()
    {
        var (connection, mailbox) = await _kit.ConnectAsync(MailboxKinds.Imap);
        var flow = await _kit.SaveFlowAsync("Once", new MailTriggerFilter(null, "report"));

        await _kit.TrustAsync("ops@vendor.test");
        await _kit.SyncAsync();
        mailbox.Add("Monthly report", "ops@vendor.test", "numbers", DateTimeOffset.UtcNow);
        await _kit.SyncAsync();
        await _kit.SyncAsync();
        await _kit.SyncAsync();

        Assert.Equal(1, mailbox.Fetches);
        Assert.Single(await _kit.MessagesAsync(connection.Id));
        Assert.Single(await _kit.EventsAsync());
        Assert.Single(await _kit.ExecutionsAsync(flow));
    }

    [Theory]
    [InlineData(MailboxKinds.Gmail, "", "")]
    [InlineData(MailboxKinds.Gmail, "Receipts", "Receipts")]
    [InlineData(MailboxKinds.Microsoft365, "Projects", "Projects")]
    [InlineData(MailboxKinds.Imap, "INBOX.Orders", "INBOX.Orders")]
    public async Task A_mailbox_reads_the_folder_or_label_it_names_and_the_inbox_when_it_names_none(string kind, string folder, string expected)
    {
        var (connection, _) = await _kit.ConnectAsync(kind, folder);

        await _kit.SyncAsync();

        Assert.Contains((connection.Id, kind, expected), _kit.Readers.Opened);
    }

    [Fact]
    public async Task A_mail_that_fails_is_tried_again_on_the_next_runs_and_given_up_after_three_attempts_without_holding_back_the_others()
    {
        var (connection, mailbox) = await _kit.ConnectAsync(MailboxKinds.Gmail);

        await _kit.SyncAsync();

        var failing = mailbox.Add("Boom", "x@vendor.test", "broken", DateTimeOffset.UtcNow.AddMinutes(-1));
        var fine = mailbox.Add("Fine", "x@vendor.test", "ok", DateTimeOffset.UtcNow);

        mailbox.FailingSubjects.Add("Boom");
        await _kit.SyncAsync();

        var first = await _kit.MessagesAsync(connection.Id);

        Assert.Equal([(failing.MessageId, MailStatuses.Pending, 1), (fine.MessageId, MailStatuses.Handled, 1)], first.OrderBy(row => row.MessageId).Select(row => (row.MessageId, row.Status, row.Attempts)));
        Assert.Equal(("2", 1), ((await _kit.StateAsync(connection.Id))!.Cursor, (await _kit.StateAsync(connection.Id))!.LastFailed));

        await _kit.SyncAsync();
        await _kit.SyncAsync();

        var last = (await _kit.MessagesAsync(connection.Id)).Single(row => row.MessageId == failing.MessageId);
        var fetchesWhenGivenUp = mailbox.Fetches;

        Assert.Equal((MailStatuses.Failed, 3), (last.Status, last.Attempts));
        Assert.Contains("could not deliver", last.Error);

        using var scope = host.Host.Services.CreateScope();

        var summary = await scope.ServiceProvider.GetRequiredService<MailConnection>().SummaryAsync(PowerLoomHost.Vault, CancellationToken.None);

        Assert.Equal(1, summary.Mailboxes.Single(entry => entry.Id == connection.Id).Parked);

        await _kit.SyncAsync();

        Assert.Equal(fetchesWhenGivenUp, mailbox.Fetches);
    }

    [Fact]
    public async Task A_mailbox_that_cannot_be_read_keeps_its_error_and_cursor_and_the_others_still_run()
    {
        var (broken, brokenMailbox) = await _kit.ConnectAsync(MailboxKinds.Gmail, name: "broken box");
        var (working, workingMailbox) = await _kit.ConnectAsync(MailboxKinds.Microsoft365, name: "working box");

        await _kit.SyncAsync();
        brokenMailbox.ListingError = "Invalid grant: the sign-in was revoked.";
        workingMailbox.Add("Hello", "a@vendor.test", "hi", DateTimeOffset.UtcNow);
        await _kit.SyncAsync();

        var brokenState = await _kit.StateAsync(broken.Id);

        Assert.Equal(("Invalid grant: the sign-in was revoked.", "0"), (brokenState!.LastError, brokenState.Cursor));
        Assert.Null((await _kit.StateAsync(working.Id))!.LastError);
        Assert.Equal(MailStatuses.Handled, Assert.Single(await _kit.MessagesAsync(working.Id)).Status);
    }

    [Fact]
    public async Task A_disabled_mailbox_is_skipped()
    {
        var (connection, mailbox) = await _kit.ConnectAsync(MailboxKinds.Imap);

        await _kit.ChangeMailboxAsync(connection.Id, entry => entry.Enabled = false);
        await _kit.SyncAsync();

        Assert.Equal(0, mailbox.Starts + mailbox.Listings);
        Assert.Null(await _kit.StateAsync(connection.Id));
    }

    [Fact]
    public async Task A_mailbox_whose_folder_or_account_changed_starts_over_and_the_mail_that_came_meanwhile_is_not_handled()
    {
        var (connection, mailbox) = await _kit.ConnectAsync(MailboxKinds.Gmail);

        await _kit.SaveFlowAsync("Identity", new MailTriggerFilter(null, "news"));
        await _kit.SyncAsync();
        mailbox.Add("News while the label changed", "a@vendor.test", "x", DateTimeOffset.UtcNow);
        await _kit.ChangeMailboxAsync(connection.Id, entry => entry.Folder = "Other label");
        await _kit.SyncAsync();

        var state = await _kit.StateAsync(connection.Id);

        Assert.Equal((2, 0), (mailbox.Starts, mailbox.Fetches));
        Assert.Contains("|Other label|", state!.Identity);
        Assert.Empty(await _kit.EventsAsync());
    }

    [Fact]
    public async Task A_cursor_the_provider_lost_starts_the_mailbox_over_from_its_position_now()
    {
        var (connection, mailbox) = await _kit.ConnectAsync(MailboxKinds.Imap);

        await _kit.SaveFlowAsync("Lost", new MailTriggerFilter(null, "news"));
        await _kit.SyncAsync();
        mailbox.Add("News before the renumbering", "a@vendor.test", "x", DateTimeOffset.UtcNow);
        mailbox.LoseCursor = true;
        await _kit.SyncAsync();

        Assert.Equal(("1", 2), ((await _kit.StateAsync(connection.Id))!.Cursor, mailbox.Starts));

        mailbox.LoseCursor = false;
        mailbox.Add("News after", "a@vendor.test", "y", DateTimeOffset.UtcNow);
        await _kit.SyncAsync();

        Assert.Equal("News after", Assert.Single(await _kit.MessagesAsync(connection.Id)).Subject);
    }

    [Fact]
    public async Task A_mail_over_the_size_cap_is_set_aside_without_being_fetched()
    {
        var (connection, mailbox) = await _kit.ConnectAsync(MailboxKinds.Gmail);

        await _kit.SaveFlowAsync("Size", new MailTriggerFilter(null, "huge"));
        await _kit.SyncAsync();
        mailbox.ReportedSizes["Huge attachment"] = 30L * 1024 * 1024;
        mailbox.Add("Huge attachment", "a@vendor.test", "x", DateTimeOffset.UtcNow);
        mailbox.Add("Normal", "a@vendor.test", "y", DateTimeOffset.UtcNow);
        await _kit.SyncAsync();

        var rows = (await _kit.MessagesAsync(connection.Id)).OrderBy(row => row.MessageId).ToList();

        Assert.Equal([MailStatuses.Skipped, MailStatuses.Handled], rows.Select(row => row.Status));
        Assert.Contains("over the 25 MB cap", rows[0].Error);
        Assert.Equal(1, mailbox.Fetches);
        Assert.Empty(await _kit.EventsAsync());
    }

    [Fact]
    public async Task A_run_that_takes_longer_than_the_deadline_is_cancelled_and_says_so()
    {
        var (connection, mailbox) = await _kit.ConnectAsync(MailboxKinds.Imap);

        await _kit.SyncAsync();

        mailbox.Hang = true;

        using var scope = host.Host.Services.CreateScope();
        var services = scope.ServiceProvider;
        var sync = new MailboxSync(services.GetRequiredService<IMailboxReaders>(), services.GetRequiredService<MailLedger>(), services.GetRequiredService<MailHandling>(), Options.Create(new MailOptions { RunDeadlineSeconds = 1 }), NullLogger<MailboxSync>.Instance);
        var state = (await _kit.StateAsync(connection.Id))!;
        var started = DateTime.UtcNow;

        var run = await sync.RunAsync(PowerLoomHost.Vault, connection, state, 50, NoRules, CancellationToken.None);

        Assert.Equal("The run took longer than 1 seconds and was cancelled.", run.Error);
        Assert.Equal(state.Cursor, run.Cursor);
        Assert.InRange(DateTime.UtcNow - started, TimeSpan.Zero, TimeSpan.FromSeconds(20));
    }

    [Fact]
    public async Task A_mail_that_hangs_is_cut_off_and_parked_after_three_runs_while_the_mailbox_keeps_moving()
    {
        var (connection, mailbox) = await _kit.ConnectAsync(MailboxKinds.Imap);

        await _kit.SyncAsync();

        var poison = mailbox.Add("Poison", "a@vendor.test", "x", DateTimeOffset.UtcNow);
        var fine = mailbox.Add("Fine", "a@vendor.test", "y", DateTimeOffset.UtcNow);

        mailbox.HangingSubjects.Add("Poison");

        using var scope = host.Host.Services.CreateScope();
        var sync = MailboxSyncWith(scope, new MailOptions { MailTimeoutSeconds = 1 });
        var state = (await _kit.StateAsync(connection.Id))!;

        for (var run = 0; run < 4; run++)
            state.Cursor = (await sync.RunAsync(PowerLoomHost.Vault, connection, state, 50, NoRules, CancellationToken.None)).Cursor;

        var rows = (await _kit.MessagesAsync(connection.Id)).ToDictionary(row => row.MessageId);

        Assert.Equal(("2", 3), (state.Cursor, mailbox.Fetches - 1));
        Assert.Equal((MailStatuses.Failed, 3), (rows[poison.MessageId].Status, rows[poison.MessageId].Attempts));
        Assert.Equal(MailStatuses.Handled, rows[fine.MessageId].Status);
        Assert.Contains("took longer than 1 seconds", rows[poison.MessageId].Error);
    }

    [Fact]
    public async Task A_mail_whose_attempts_were_used_up_by_cancelled_runs_is_parked_before_it_is_fetched_again()
    {
        var (connection, mailbox) = await _kit.ConnectAsync(MailboxKinds.Gmail);
        var mail = mailbox.Add("Stuck", "a@vendor.test", "x", DateTimeOffset.UtcNow);

        using var scope = host.Host.Services.CreateScope();
        var ledger = scope.ServiceProvider.GetRequiredService<MailLedger>();

        for (var attempt = 1; attempt <= 3; attempt++)
            Assert.NotNull(await ledger.BeginAttemptAsync(PowerLoomHost.Vault, connection.Id, mail, CancellationToken.None));

        Assert.Null(await ledger.BeginAttemptAsync(PowerLoomHost.Vault, connection.Id, mail, CancellationToken.None));
        Assert.Equal(MailStatuses.Failed, Assert.Single(await _kit.MessagesAsync(connection.Id)).Status);
    }

    [Fact]
    public async Task A_run_handles_about_max_mails_counting_the_retries_and_the_rest_waits_for_the_next_run()
    {
        var (connection, mailbox) = await _kit.ConnectAsync(MailboxKinds.Imap);

        await _kit.SyncAsync();
        mailbox.FailingSubjects.Add("Boom");
        mailbox.Add("Boom", "a@vendor.test", "x", DateTimeOffset.UtcNow);
        mailbox.Add("B", "a@vendor.test", "x", DateTimeOffset.UtcNow);
        mailbox.Add("C", "a@vendor.test", "x", DateTimeOffset.UtcNow);
        mailbox.Add("D", "a@vendor.test", "x", DateTimeOffset.UtcNow);

        using var scope = host.Host.Services.CreateScope();
        var sync = MailboxSyncWith(scope, new MailOptions());
        var state = (await _kit.StateAsync(connection.Id))!;
        var first = await sync.RunAsync(PowerLoomHost.Vault, connection, state, 2, NoRules, CancellationToken.None);

        state.Cursor = first.Cursor;

        var second = await sync.RunAsync(PowerLoomHost.Vault, connection, state, 2, NoRules, CancellationToken.None);

        Assert.Equal(("2", "3"), (first.Cursor, second.Cursor));
        Assert.Equal(4, mailbox.Fetches);
    }

    [Fact]
    public async Task A_mailbox_that_starts_over_parks_the_mails_it_was_still_retrying()
    {
        var (connection, mailbox) = await _kit.ConnectAsync(MailboxKinds.Gmail);

        await _kit.SyncAsync();
        mailbox.FailingSubjects.Add("Boom");
        mailbox.Add("Boom", "a@vendor.test", "x", DateTimeOffset.UtcNow);
        await _kit.SyncAsync();
        await _kit.ChangeMailboxAsync(connection.Id, entry => entry.Folder = "Elsewhere");
        await _kit.SyncAsync();

        var row = Assert.Single(await _kit.MessagesAsync(connection.Id));

        Assert.Equal(MailStatuses.Failed, row.Status);
        Assert.Contains("started over", row.Error);
    }

    [Fact]
    public async Task A_mailbox_removed_while_its_run_is_going_leaves_no_rows_or_state_behind()
    {
        var (connection, mailbox) = await _kit.ConnectAsync(MailboxKinds.Microsoft365);

        await _kit.SyncAsync();
        mailbox.Add("Hello", "a@vendor.test", "x", DateTimeOffset.UtcNow);
        mailbox.OnRead = () => _kit.RemoveMailboxAsync(connection.Id);
        await _kit.SyncAsync();

        Assert.Empty(await _kit.MessagesAsync(connection.Id));
        Assert.Null(await _kit.StateAsync(connection.Id));
    }

    [Fact]
    public async Task The_steps_after_the_link_job_run_once_per_run_not_once_per_mail()
    {
        var (connection, mailbox) = await _kit.ConnectAsync(MailboxKinds.Gmail);
        var counting = new CountingLinkJob();

        await _kit.ChooseLinkJobAsync(connection.Id);
        await _kit.TrustAsync("a@vendor.test");

        using var scope = host.Host.Services.CreateScope();
        var services = scope.ServiceProvider;
        var handling = new MailHandling(services.GetRequiredService<MailLedger>(), services.GetRequiredService<PowerLoom.Features.Flows.SyncTriggerPublisher>(), counting, services.GetRequiredService<TrustedAddresses>(), services.GetRequiredService<AdminMailNotifier>(), NullLogger<MailHandling>.Instance);
        var boxSync = new MailboxSync(services.GetRequiredService<IMailboxReaders>(), services.GetRequiredService<MailLedger>(), handling, Options.Create(new MailOptions()), NullLogger<MailboxSync>.Instance);
        var sync = new MailSync(services.GetRequiredService<MailSettingsStore>(), services.GetRequiredService<MailStateStore>(), services.GetRequiredService<PowerLoom.Features.ImportSources.ImportSettingsStore>(), services.GetRequiredService<MailTriggerFlows>(), boxSync, services.GetRequiredService<MailLedger>(), counting, Options.Create(new MailOptions()), TimeProvider.System, NullLogger<MailSync>.Instance);

        await sync.RunAsync(PowerLoomHost.Vault, CancellationToken.None);

        var link = """<a href="https://dev.azure.com/org/proj/_workitems/edit/1">PBI</a>""";

        mailbox.Add("Sprint Planning one", "a@vendor.test", "x", DateTimeOffset.UtcNow, link);
        mailbox.Add("Backlog Refinement two", "a@vendor.test", "x", DateTimeOffset.UtcNow, link);
        mailbox.Add("Unrelated", "a@vendor.test", "x", DateTimeOffset.UtcNow, link);
        await sync.RunAsync(PowerLoomHost.Vault, CancellationToken.None);

        Assert.Equal((2, 1), (counting.Imports, counting.HandOuts));
    }

    [Fact]
    public async Task A_run_cut_off_by_its_deadline_still_reports_the_link_jobs_that_ran_so_their_hand_out_steps_run()
    {
        var (connection, mailbox) = await _kit.ConnectAsync(MailboxKinds.Gmail);
        var counting = new CountingLinkJob();

        await _kit.TrustAsync("a@vendor.test");
        await _kit.SyncAsync();

        var link = """<a href="https://dev.azure.com/org/proj/_workitems/edit/1">PBI</a>""";

        mailbox.Add("Sprint Planning one", "a@vendor.test", "x", DateTimeOffset.UtcNow, link);
        mailbox.Add("Slow one", "a@vendor.test", "x", DateTimeOffset.UtcNow);
        mailbox.HangingSubjects.Add("Slow one");

        using var scope = host.Host.Services.CreateScope();
        var services = scope.ServiceProvider;
        var handling = new MailHandling(services.GetRequiredService<MailLedger>(), services.GetRequiredService<PowerLoom.Features.Flows.SyncTriggerPublisher>(), counting, services.GetRequiredService<TrustedAddresses>(), services.GetRequiredService<AdminMailNotifier>(), NullLogger<MailHandling>.Instance);
        var sync = new MailboxSync(services.GetRequiredService<IMailboxReaders>(), services.GetRequiredService<MailLedger>(), handling, Options.Create(new MailOptions { RunDeadlineSeconds = 1, MailTimeoutSeconds = 60 }), NullLogger<MailboxSync>.Instance);
        var state = (await _kit.StateAsync(connection.Id))!;

        var rules = new MailRules([], new LinkJob { MailboxId = connection.Id });
        var run = await sync.RunAsync(PowerLoomHost.Vault, connection, state, 50, rules, CancellationToken.None);

        Assert.Contains("longer than 1 seconds", run.Error);
        Assert.Equal((1, 1), (run.Handled, run.LinkJobs));
    }

    [Fact]
    public void A_pile_of_mail_syncs_asked_for_before_a_run_began_collapses_into_that_run()
    {
        var log = new MailRunLog(TimeProvider.System);
        var asked = DateTimeOffset.UtcNow;

        Assert.True(log.TryBegin("v1", asked));
        Assert.False(log.TryBegin("v1", asked));
        Assert.False(log.TryBegin("v1", asked.AddMilliseconds(-5)));
        Assert.True(log.TryBegin("v2", asked));
        Assert.True(log.TryBegin("v1", DateTimeOffset.UtcNow.AddSeconds(1)));
    }

    private MailboxSync MailboxSyncWith(IServiceScope scope, MailOptions options)
    {
        var services = scope.ServiceProvider;

        return new MailboxSync(services.GetRequiredService<IMailboxReaders>(), services.GetRequiredService<MailLedger>(), services.GetRequiredService<MailHandling>(), Options.Create(options), NullLogger<MailboxSync>.Instance);
    }

    private sealed class CountingLinkJob : IMailLinkJob
    {
        public int Imports { get; private set; }

        public int HandOuts { get; private set; }

        public Task<Outcome<string>> ImportAsync(string vault, PowerLoom.Contracts.Imports.PbiImportRequest request, CancellationToken cancellation)
        {
            Imports++;

            return Task.FromResult(Outcome<string>.Success("ok"));
        }

        public Task HandOutAsync(string vault, CancellationToken cancellation)
        {
            HandOuts++;

            return Task.CompletedTask;
        }
    }

    [Fact]
    public void The_mail_sync_runs_on_its_own_queue_not_in_the_shared_vault_slots()
    {
        Assert.False(typeof(IVaultScoped).IsAssignableFrom(typeof(SyncMail)));
    }
}
