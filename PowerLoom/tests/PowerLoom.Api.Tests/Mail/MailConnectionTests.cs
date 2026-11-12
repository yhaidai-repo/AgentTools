using System.Text.Json;
using Alba;
using Microsoft.Extensions.DependencyInjection;
using PowerLoom.AdoIntegration.Features.SyncPbis.Models;
using PowerLoom.Contracts;
using PowerLoom.Infrastructure.Scheduling;
using PowerLoom.MailIntegration.Features.Connection.Models;
using PowerLoom.MailIntegration.Settings;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Vaults;
using Wolverine;
using Wolverine.Tracking;

namespace PowerLoom.Api.Tests.Mail;

// Connecting mailboxes and the OAuth apps (plan AD): per vault, stored like the other integrations, secrets never shown again. The test of a
// mailbox, the schedule and Import now.
[Collection(PowerLoomCollection.Name)]
public sealed class MailConnectionTests(PowerLoomHost host) : IAsyncLifetime
{
    private readonly MailTestKit _kit = new(host);

    public Task InitializeAsync() => _kit.CleanAsync();

    public async Task DisposeAsync()
    {
        await _kit.CleanAsync();

        using var scope = host.Host.Services.CreateScope();

        await VaultFeatures.SetAsync(scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>(), PowerLoomHost.Vault, VaultFeatures.MailSync, false, CancellationToken.None);
    }

    [Fact]
    public async Task The_oauth_apps_are_saved_per_vault_and_the_summary_shows_the_ids_but_never_the_secrets()
    {
        await host.Host.PutJson(new SaveMailOAuthRequest("google-id", "google-secret", "ms-id", "ms-secret", "contoso.test"), $"/api/vaults/{PowerLoomHost.Vault}/mail/oauth").Receive<MailSummary>();

        // An empty secret keeps the saved one.
        var summary = await host.Host.PutJson(new SaveMailOAuthRequest("google-id-2", "", "ms-id", null, null), $"/api/vaults/{PowerLoomHost.Vault}/mail/oauth").Receive<MailSummary>();
        var raw = JsonSerializer.Serialize(summary);

        Assert.Equal(new MailOAuthSummary("google-id-2", true, "ms-id", true, "common"), summary!.OAuth);
        Assert.DoesNotContain("google-secret", raw);
        Assert.DoesNotContain("ms-secret", raw);

        using var scope = host.Host.Services.CreateScope();
        var stored = await scope.ServiceProvider.GetRequiredService<MailSettingsStore>().ReadAsync(PowerLoomHost.Vault, CancellationToken.None);

        Assert.Equal(("google-secret", "ms-secret"), (stored.OAuth.GoogleClientSecret, stored.OAuth.MicrosoftClientSecret));
    }

    [Fact]
    public async Task An_imap_mailbox_keeps_its_app_password_out_of_the_summary_and_keeps_it_when_the_form_leaves_it_empty()
    {
        var saved = await host.Host.PutJson(Imap(null, "Work imap", "app-password-1"), $"/api/vaults/{PowerLoomHost.Vault}/mail/mailboxes").Receive<MailboxSummary>();
        var again = await host.Host.PutJson(Imap(saved!.Id, "Work imap", null) with { Folder = "INBOX.Orders" }, $"/api/vaults/{PowerLoomHost.Vault}/mail/mailboxes").Receive<MailboxSummary>();

        Assert.Equal(("imap.example.com", 993, true, "me", true, true), (again!.ImapHost, again.ImapPort, again.ImapSsl, again.ImapUser, again.HasImapPassword, again.IsConnected));
        Assert.Equal(("INBOX.Orders", saved.Id), (again.Folder, again.Id));
        Assert.DoesNotContain("app-password-1", JsonSerializer.Serialize(again));

        using var scope = host.Host.Services.CreateScope();
        var stored = (await scope.ServiceProvider.GetRequiredService<MailSettingsStore>().ReadAsync(PowerLoomHost.Vault, CancellationToken.None)).Mailboxes.Single();

        Assert.Equal("app-password-1", stored.ImapPassword);
    }

    [Fact]
    public async Task The_saved_app_password_is_never_kept_for_another_host_port_or_user()
    {
        var saved = await host.Host.PutJson(Imap(null, "Moves", "app-password-1"), $"/api/vaults/{PowerLoomHost.Vault}/mail/mailboxes").Receive<MailboxSummary>();

        Assert.Contains("enter the app password again", await RefusedAsync(Imap(saved!.Id, "Moves", null) with { ImapHost = "evil.example.com" }));
        Assert.Contains("enter the app password again", await RefusedAsync(Imap(saved.Id, "Moves", null) with { ImapUser = "someone-else" }));
        Assert.Contains("enter the app password again", await RefusedAsync(Imap(saved.Id, "Moves", null) with { ImapPort = 143 }));

        Assert.Contains("enter the app password again", await RefusedAsync(Imap(saved.Id, "Moves", "   ") with { ImapHost = "evil.example.com" }));

        var again = await host.Host.PutJson(Imap(saved.Id, "Moves", "app-password-2") with { ImapHost = "other.example.com" }, $"/api/vaults/{PowerLoomHost.Vault}/mail/mailboxes").Receive<MailboxSummary>();
        var renamed = await host.Host.PutJson(Imap(saved.Id, "Moves renamed", null) with { ImapHost = "other.example.com", DmarcAuthservId = " mail.example.com " }, $"/api/vaults/{PowerLoomHost.Vault}/mail/mailboxes").Receive<MailboxSummary>();

        Assert.Equal("other.example.com", again!.ImapHost);
        Assert.Equal(("Moves renamed", "mail.example.com"), (renamed!.Name, renamed.DmarcAuthservId));
    }

    [Fact]
    public async Task A_new_mailbox_gets_the_exporters_subjects_for_the_link_job_and_an_empty_list_turns_it_off_until_set_again()
    {
        var saved = await host.Host.PutJson(Imap(null, "Subjects", "pw"), $"/api/vaults/{PowerLoomHost.Vault}/mail/mailboxes").Receive<MailboxSummary>();
        var off = await host.Host.PutJson(Imap(saved!.Id, "Subjects", null) with { LinkJobSubjects = [] }, $"/api/vaults/{PowerLoomHost.Vault}/mail/mailboxes").Receive<MailboxSummary>();
        var kept = await host.Host.PutJson(Imap(saved.Id, "Subjects", null), $"/api/vaults/{PowerLoomHost.Vault}/mail/mailboxes").Receive<MailboxSummary>();
        var own = await host.Host.PutJson(Imap(saved.Id, "Subjects", null) with { LinkJobSubjects = [" Release notes ", "release notes", ""] }, $"/api/vaults/{PowerLoomHost.Vault}/mail/mailboxes").Receive<MailboxSummary>();

        Assert.Equal(["Backlog Refinement", "Sprint Planning"], saved.LinkJobSubjects);
        Assert.Empty(off!.LinkJobSubjects);
        Assert.Empty(kept!.LinkJobSubjects);
        Assert.Equal(["Release notes"], own!.LinkJobSubjects);
    }

    [Fact]
    public async Task A_mailbox_that_is_not_valid_is_refused_with_the_reason()
    {
        Assert.Contains("needs a name", await RefusedAsync(Imap(null, " ", "pw")));
        Assert.Contains("isn't one of", await RefusedAsync(Imap(null, "Odd", "pw") with { Kind = "pop3" }));
        Assert.Contains("host and a user", await RefusedAsync(Imap(null, "No host", "pw") with { ImapHost = "" }));
        Assert.Contains("app password", await RefusedAsync(Imap(null, "No password", null)));
        Assert.Contains("port", await RefusedAsync(Imap(null, "Bad port", "pw") with { ImapPort = 70000 }));

        await host.Host.PutJson(Imap(null, "Taken", "pw"), $"/api/vaults/{PowerLoomHost.Vault}/mail/mailboxes").Receive<MailboxSummary>();

        Assert.Contains("already has a mailbox named", await RefusedAsync(Imap(null, "taken", "pw")));
    }

    [Fact]
    public async Task A_mailbox_is_tested_and_disconnecting_it_takes_its_sync_state_and_mails_with_it()
    {
        var (connection, mailbox) = await _kit.ConnectAsync(MailboxKinds.Gmail, "Receipts");

        var ok = await host.Host.PostJson(new { }, $"/api/vaults/{PowerLoomHost.Vault}/mail/mailboxes/{connection.Id}/test").Receive<MailboxCheck>();

        Assert.True(ok!.Ok);

        mailbox.ListingError = "Invalid grant: the sign-in was revoked.";

        var broken = await host.Host.PostJson(new { }, $"/api/vaults/{PowerLoomHost.Vault}/mail/mailboxes/{connection.Id}/test").Receive<MailboxCheck>();

        Assert.Equal((false, "Invalid grant: the sign-in was revoked."), (broken!.Ok, broken.Message));

        mailbox.ListingError = null;
        await _kit.SyncAsync();
        await host.Host.Scenario(scenario =>
        {
            scenario.Delete.Url($"/api/vaults/{PowerLoomHost.Vault}/mail/mailboxes/{connection.Id}");
            scenario.StatusCodeShouldBeOk();
        });

        Assert.Null(await _kit.StateAsync(connection.Id));
        Assert.Empty(await _kit.MessagesAsync(connection.Id));
    }

    [Fact]
    public async Task The_mail_sync_runs_on_the_vaults_import_schedule_only_with_the_switch_on_and_a_connected_mailbox()
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();
        var cron = host.Host.Services.GetServices<ICronSource>().Single(source => source.GetType().Name == "MailCronSource");

        await VaultFeatures.SetAsync(db, PowerLoomHost.Vault, VaultFeatures.MailSync, true, CancellationToken.None);

        Assert.DoesNotContain(await cron.EntriesAsync(CancellationToken.None), entry => entry.Key == $"mail:{PowerLoomHost.Vault}");

        await _kit.ConnectAsync(MailboxKinds.Imap);

        var entry = Assert.Single(await cron.EntriesAsync(CancellationToken.None), candidate => candidate.Key == $"mail:{PowerLoomHost.Vault}");

        Assert.Equal(new SyncMail(PowerLoomHost.Vault), entry.Message);

        await VaultFeatures.SetAsync(db, PowerLoomHost.Vault, VaultFeatures.MailSync, false, CancellationToken.None);

        Assert.DoesNotContain(await cron.EntriesAsync(CancellationToken.None), candidate => candidate.Key == $"mail:{PowerLoomHost.Vault}");
    }

    [Fact]
    public async Task Import_now_reads_the_mailboxes()
    {
        var (_, mailbox) = await _kit.ConnectAsync(MailboxKinds.Microsoft365);

        var session = await host.Host.Services.TrackActivity().Timeout(TimeSpan.FromSeconds(30)).ExecuteAndWaitAsync((Func<IMessageContext, Task>)(async _ =>
        {
            await host.Host.Scenario(scenario =>
            {
                scenario.Post.Json(new SyncPbisRequest(PowerLoomHost.Vault, null, SyncSources.Imports)).ToUrl("/api/ado/pbis/sync");
                scenario.StatusCodeShouldBe(202);
            });
        }));

        Assert.Contains(session.Executed.MessagesOf<SyncMail>(), message => message.Vault == PowerLoomHost.Vault);
        Assert.Equal("mail", session.Executed.Envelopes().Single(envelope => envelope.Message is SyncMail).Destination!.Host);
        Assert.Equal(1, mailbox.Starts + mailbox.Listings);
    }

    private async Task<string> RefusedAsync(SaveMailboxRequest request)
    {
        var result = await host.Host.Scenario(scenario =>
        {
            scenario.Put.Json(request).ToUrl($"/api/vaults/{PowerLoomHost.Vault}/mail/mailboxes");
            scenario.IgnoreStatusCode();
        });

        Assert.InRange(result.Context.Response.StatusCode, 400, 409);

        return await result.ReadAsTextAsync();
    }

    private static SaveMailboxRequest Imap(string? id, string name, string? password)
    {
        return new SaveMailboxRequest(id, name, MailboxKinds.Imap, true, null, "imap.example.com", null, null, "me", password);
    }
}
