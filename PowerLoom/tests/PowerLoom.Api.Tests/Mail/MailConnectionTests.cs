using System.Text.Json;
using Alba;
using Microsoft.Extensions.DependencyInjection;
using PowerLoom.AdoIntegration.Features.SyncPbis.Models;
using Microsoft.EntityFrameworkCore;
using PowerLoom.Contracts;
using PowerLoom.GoogleDriveIntegration.Features.Connection.Models;
using PowerLoom.GoogleDriveIntegration.Settings;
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
        await SaveGoogleClientAsync("", "");

        using var scope = host.Host.Services.CreateScope();

        await VaultFeatures.SetAsync(scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>(), PowerLoomHost.Vault, VaultFeatures.MailSync, false, CancellationToken.None);
    }

    [Fact]
    public async Task The_microsoft_app_is_saved_per_vault_and_the_summary_shows_the_id_but_never_the_secret()
    {
        await host.Host.PutJson(new SaveMailOAuthRequest("ms-id", "ms-secret", "contoso.test"), $"/api/vaults/{PowerLoomHost.Vault}/mail/oauth").Receive<MailSummary>();

        // An empty secret keeps the saved one.
        var summary = await host.Host.PutJson(new SaveMailOAuthRequest("ms-id-2", "", null), $"/api/vaults/{PowerLoomHost.Vault}/mail/oauth").Receive<MailSummary>();

        Assert.Equal(new MailOAuthSummary("ms-id-2", true, "common"), summary!.OAuth);
        Assert.DoesNotContain("ms-secret", JsonSerializer.Serialize(summary));

        using var scope = host.Host.Services.CreateScope();
        var stored = await scope.ServiceProvider.GetRequiredService<MailSettingsStore>().ReadAsync(PowerLoomHost.Vault, CancellationToken.None);

        Assert.Equal("ms-secret", stored.OAuth.MicrosoftClientSecret);
    }

    [Fact]
    public async Task The_summary_says_whether_the_google_account_has_the_client_gmail_signs_in_with()
    {
        await SaveGoogleClientAsync("", "");

        var without = await host.Host.GetAsJson<MailSummary>($"/api/vaults/{PowerLoomHost.Vault}/mail");

        await SaveGoogleClientAsync("google-id", "google-secret");

        var with = await host.Host.GetAsJson<MailSummary>($"/api/vaults/{PowerLoomHost.Vault}/mail");

        Assert.Equal((false, true), (without!.HasGoogleClient, with!.HasGoogleClient));
        Assert.DoesNotContain("google-secret", JsonSerializer.Serialize(with));
    }

    [Fact]
    public async Task A_stored_value_from_before_the_merge_still_reads_and_drops_the_old_google_client_on_the_next_save()
    {
        using var scope = host.Host.Services.CreateScope();
        var store = scope.ServiceProvider.GetRequiredService<MailSettingsStore>();
        var old = """{"oAuth":{"googleClientId":"old-web-client","googleClientSecret":"old-secret","microsoftClientId":"ms-id","microsoftClientSecret":"ms-secret","microsoftTenant":"common"},"mailboxes":[],"pending":[],"linkJob":{}}""";

        await scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>().Database.ExecuteSqlAsync($"insert into config (key, value, updated_at) values ({"vault:" + PowerLoomHost.Vault + ":mail"}, {old}::jsonb, now()) on conflict (key) do update set value = excluded.value");

        var read = await store.ReadAsync(PowerLoomHost.Vault, CancellationToken.None);

        await store.UpdateAsync(PowerLoomHost.Vault, all => (0, true), CancellationToken.None);

        var raw = await scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>().Configs.Where(row => row.Key == "vault:" + PowerLoomHost.Vault + ":mail").Select(row => row.Value).SingleAsync();

        Assert.Equal("ms-id", read.OAuth.MicrosoftClientId);
        Assert.DoesNotContain("old-web-client", raw);
        Assert.DoesNotContain("old-secret", raw);
    }

    [Fact]
    public async Task Replacing_the_google_client_signs_the_gmail_mailboxes_out_but_saving_the_same_client_does_not()
    {
        var url = $"/api/vaults/{PowerLoomHost.Vault}/google-drive";

        await host.Host.PutJson(new SaveGoogleDriveRequest(true, "client-1", "secret-1"), url).Receive<GoogleDriveSummary>();

        var (gmail, _) = await _kit.ConnectAsync(MailboxKinds.Gmail);
        var (microsoft, _) = await _kit.ConnectAsync(MailboxKinds.Microsoft365);

        await StorePendingSignInAsync(gmail.Id);
        await host.Host.PutJson(new SaveGoogleDriveRequest(true, "client-1", "secret-2"), url).Receive<GoogleDriveSummary>();

        var sameClient = await StoredMailAsync();

        await host.Host.PutJson(new SaveGoogleDriveRequest(true, "client-2", null), url).Receive<GoogleDriveSummary>();

        var replaced = await StoredMailAsync();

        Assert.Equal(("refresh", 1), (sameClient.Mailboxes.Single(entry => entry.Id == gmail.Id).RefreshToken, sameClient.Pending.Count));
        Assert.Equal(("", "refresh", 0), (replaced.Mailboxes.Single(entry => entry.Id == gmail.Id).RefreshToken, replaced.Mailboxes.Single(entry => entry.Id == microsoft.Id).RefreshToken, replaced.Pending.Count));
        Assert.False(replaced.Mailboxes.Single(entry => entry.Id == gmail.Id).IsConnected);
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

    private async Task StorePendingSignInAsync(string mailboxId)
    {
        using var scope = host.Host.Services.CreateScope();

        await scope.ServiceProvider.GetRequiredService<MailSettingsStore>().UpdateAsync(PowerLoomHost.Vault, all =>
        {
            all.Pending.Add(new PendingAuthorisation { State = "s.1", MailboxId = mailboxId, Verifier = "v", RedirectUri = "http://127.0.0.1:3130/settings/mail/callback", ExpiresAt = DateTime.UtcNow.AddMinutes(10) });

            return (0, true);
        }, CancellationToken.None);
    }

    private async Task<MailSettings> StoredMailAsync()
    {
        using var scope = host.Host.Services.CreateScope();

        return await scope.ServiceProvider.GetRequiredService<MailSettingsStore>().ReadAsync(PowerLoomHost.Vault, CancellationToken.None);
    }

    private async Task SaveGoogleClientAsync(string id, string secret)
    {
        using var scope = host.Host.Services.CreateScope();

        await scope.ServiceProvider.GetRequiredService<GoogleDriveSettingsStore>().SaveAsync(PowerLoomHost.Vault, new GoogleDriveSettings { ClientId = id, ClientSecret = secret }, CancellationToken.None);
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

    [Fact]
    public async Task An_app_password_is_saved_without_the_spaces_gmail_shows_it_with()
    {
        var saved = await host.Host.PutJson(Imap(null, "Grouped", " abcd efgh	ijkl  mnop "), $"/api/vaults/{PowerLoomHost.Vault}/mail/mailboxes").Receive<MailboxSummary>();

        Assert.Equal("abcdefghijklmnop", await StoredPasswordAsync());

        await host.Host.PutJson(Imap(saved!.Id, "Grouped", "wxyz 1234 abcd 5678"), $"/api/vaults/{PowerLoomHost.Vault}/mail/mailboxes").Receive<MailboxSummary>();

        Assert.Equal("wxyz1234abcd5678", await StoredPasswordAsync());
    }

    [Fact]
    public async Task An_empty_or_blank_app_password_keeps_the_saved_one()
    {
        var saved = await host.Host.PutJson(Imap(null, "Kept", "abcd efgh"), $"/api/vaults/{PowerLoomHost.Vault}/mail/mailboxes").Receive<MailboxSummary>();

        await host.Host.PutJson(Imap(saved!.Id, "Kept", " 	 "), $"/api/vaults/{PowerLoomHost.Vault}/mail/mailboxes").Receive<MailboxSummary>();
        await host.Host.PutJson(Imap(saved.Id, "Kept", ""), $"/api/vaults/{PowerLoomHost.Vault}/mail/mailboxes").Receive<MailboxSummary>();

        Assert.Equal("abcdefgh", await StoredPasswordAsync());
    }

    private async Task<string> StoredPasswordAsync()
    {
        using var scope = host.Host.Services.CreateScope();
        var stored = await scope.ServiceProvider.GetRequiredService<MailSettingsStore>().ReadAsync(PowerLoomHost.Vault, CancellationToken.None);

        return stored.Mailboxes.Single().ImapPassword;
    }

    private static SaveMailboxRequest Imap(string? id, string name, string? password)
    {
        return new SaveMailboxRequest(id, name, MailboxKinds.Imap, true, null, "imap.example.com", null, null, "me", password);
    }
}
