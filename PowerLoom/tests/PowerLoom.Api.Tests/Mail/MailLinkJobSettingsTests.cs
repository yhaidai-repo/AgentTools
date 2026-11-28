using Alba;
using Microsoft.Extensions.DependencyInjection;
using PowerLoom.MailIntegration.Features.Connection.Models;
using PowerLoom.MailIntegration.Features.LinkJobs.Models;
using PowerLoom.MailIntegration.Settings;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Settings;

namespace PowerLoom.Api.Tests.Mail;

// The vault's one link job as a setting: its API, and the one-time move from the subject lists each mailbox used to carry.
[Collection(PowerLoomCollection.Name)]
public sealed class MailLinkJobSettingsTests(PowerLoomHost host) : IAsyncLifetime
{
    private const string LinkJobPath = $"/api/vaults/{PowerLoomHost.Vault}/mail/link-job";
    private const string StoredKey = "mail";

    private readonly MailTestKit _kit = new(host);

    public Task InitializeAsync() => _kit.CleanAsync();

    public Task DisposeAsync() => _kit.CleanAsync();

    [Fact]
    public async Task The_only_mailbox_is_chosen_with_its_old_subjects()
    {
        await StoreOldSettingsAsync(Old("mbx-only", "Release notes", "Grooming"));

        var job = await ReadAsync();

        Assert.Equal("mbx-only", job.MailboxId);
        Assert.Equal(["Release notes", "Grooming"], job.Subjects);
    }

    [Fact]
    public async Task The_only_mailbox_is_chosen_even_when_its_old_list_was_empty()
    {
        await StoreOldSettingsAsync(Old("mbx-only"));

        var job = await ReadAsync();

        Assert.Equal("mbx-only", job.MailboxId);
        Assert.Empty(job.Subjects);
    }

    [Fact]
    public async Task Of_several_mailboxes_the_first_with_subjects_is_chosen()
    {
        await StoreOldSettingsAsync(Old("mbx-off"), Old("mbx-first", "Grooming"), Old("mbx-second", "Release notes"));

        var job = await ReadAsync();

        Assert.Equal("mbx-first", job.MailboxId);
        Assert.Equal(["Grooming"], job.Subjects);
    }

    [Fact]
    public async Task A_mailbox_stored_without_a_list_counts_with_the_default_subjects_it_ran_on()
    {
        await StoreOldSettingsAsync(Old("mbx-off"), new { id = "mbx-unlisted", name = "Unlisted", kind = MailboxKinds.Imap });

        var job = await ReadAsync();

        Assert.Equal("mbx-unlisted", job.MailboxId);
        Assert.Equal(LinkJob.DefaultSubjects, job.Subjects);
    }

    [Fact]
    public async Task Several_mailboxes_with_no_subjects_leave_the_job_off_with_the_default_subjects()
    {
        await StoreOldSettingsAsync(Old("mbx-one"), Old("mbx-two"));

        var job = await ReadAsync();

        Assert.Null(job.MailboxId);
        Assert.Equal(LinkJob.DefaultSubjects, job.Subjects);
    }

    [Fact]
    public async Task The_first_read_saves_the_moved_job_and_a_later_choice_is_not_moved_over_again()
    {
        await StoreOldSettingsAsync(Old("mbx-only", "Grooming"));
        await ReadAsync();

        var saved = await StoredAsync();

        Assert.Contains("\"linkJob\"", saved);
        Assert.DoesNotContain("linkJobSubjects", saved);

        await SaveAsync(new SaveLinkJobRequest(null, ["Grooming"]));

        Assert.Null((await ReadAsync()).MailboxId);
    }

    [Fact]
    public async Task A_change_before_the_first_read_keeps_the_old_subjects()
    {
        await StoreOldSettingsAsync(Old("mbx-only", "Grooming"));
        await host.Host.PutJson(new SaveMailOAuthRequest("google-id", null, null, null, null), $"/api/vaults/{PowerLoomHost.Vault}/mail/oauth").Receive<MailSummary>();

        var job = await ReadAsync();

        Assert.Equal("mbx-only", job.MailboxId);
        Assert.Equal(["Grooming"], job.Subjects);
    }

    [Fact]
    public async Task First_reads_at_the_same_time_all_get_the_moved_job()
    {
        await StoreOldSettingsAsync(Old("mbx-only", "Grooming"));

        var jobs = await Task.WhenAll(Enumerable.Range(0, 20).Select(_ => ReadFromStoreAsync()));

        Assert.All(jobs, job => Assert.Equal("mbx-only", job.MailboxId));
        Assert.DoesNotContain("linkJobSubjects", await StoredAsync());
    }

    [Fact]
    public async Task The_list_of_all_vaults_has_the_moved_job_too_and_writes_nothing()
    {
        await StoreOldSettingsAsync(Old("mbx-only", "Grooming"));

        using var scope = host.Host.Services.CreateScope();
        var vaults = await scope.ServiceProvider.GetRequiredService<MailSettingsStore>().OfAllVaultsAsync(CancellationToken.None);
        var job = vaults.Single(entry => entry.Vault == PowerLoomHost.Vault).Settings.LinkJob;

        Assert.Equal("mbx-only", job!.MailboxId);
        Assert.Contains("linkJobSubjects", await StoredAsync());
    }

    [Fact]
    public async Task A_stored_json_null_reads_as_the_job_off_and_can_be_saved_over()
    {
        await StoreAsync(null);

        var before = await ReadAsync();
        var saved = await SaveAsync(new SaveLinkJobRequest(null, ["Grooming"]));

        Assert.Null(before.MailboxId);
        Assert.Equal(LinkJob.DefaultSubjects, before.Subjects);
        Assert.Equal(["Grooming"], saved.Subjects);
    }

    [Fact]
    public async Task A_job_stored_with_null_subjects_reads_as_one_with_none()
    {
        await StoreAsync(new { linkJob = new { mailboxId = (string?)null, subjects = (string[]?)null } });

        var job = await ReadAsync();

        Assert.Null(job.MailboxId);
        Assert.Empty(job.Subjects);
    }

    [Fact]
    public async Task A_vault_without_mail_settings_has_the_job_off_with_the_default_subjects_and_a_new_mailbox_does_not_turn_it_on()
    {
        await ForgetSettingsAsync();

        var before = await ReadAsync();
        var mailbox = new SaveMailboxRequest(null, "First", MailboxKinds.Gmail, true, null, null, null, null, null, null);

        await host.Host.PutJson(mailbox, $"/api/vaults/{PowerLoomHost.Vault}/mail/mailboxes").Receive<MailboxSummary>();

        var after = await ReadAsync();

        Assert.Null(before.MailboxId);
        Assert.Null(after.MailboxId);
        Assert.Equal(LinkJob.DefaultSubjects, after.Subjects);
    }

    [Fact]
    public async Task A_save_chooses_a_mailbox_of_the_vault_and_cleans_the_subjects()
    {
        var (connection, _) = await _kit.ConnectAsync(MailboxKinds.Imap);

        var saved = await SaveAsync(new SaveLinkJobRequest(connection.Id, [" Release notes ", "release notes", ""]));
        var read = await ReadAsync();

        Assert.Equal(connection.Id, saved.MailboxId);
        Assert.Equal(["Release notes"], saved.Subjects);
        Assert.Equal(connection.Id, read.MailboxId);
        Assert.Equal(["Release notes"], read.Subjects);
    }

    [Fact]
    public async Task A_save_with_no_mailbox_and_no_subjects_turns_the_job_off()
    {
        var (connection, _) = await _kit.ConnectAsync(MailboxKinds.Imap);

        await SaveAsync(new SaveLinkJobRequest(connection.Id, ["Grooming"]));

        var off = await SaveAsync(new SaveLinkJobRequest(null, null));

        Assert.Null(off.MailboxId);
        Assert.Empty(off.Subjects);
    }

    [Theory]
    [InlineData("mbx-unknown")]
    [InlineData("")]
    public async Task A_save_for_a_mailbox_the_vault_does_not_have_is_refused_and_changes_nothing(string mailboxId)
    {
        var (connection, _) = await _kit.ConnectAsync(MailboxKinds.Imap);

        await SaveAsync(new SaveLinkJobRequest(connection.Id, ["Grooming"]));

        var refused = await host.Host.Scenario(scenario =>
        {
            scenario.Put.Json(new SaveLinkJobRequest(mailboxId, ["Other"])).ToUrl(LinkJobPath);
            scenario.StatusCodeShouldBe(400);
        });
        var kept = await ReadAsync();

        Assert.Contains("isn't connected to", await refused.ReadAsTextAsync());
        Assert.Equal(connection.Id, kept.MailboxId);
        Assert.Equal(["Grooming"], kept.Subjects);
    }

    [Fact]
    public async Task The_link_job_of_an_unknown_vault_is_not_found()
    {
        await host.Host.Scenario(scenario =>
        {
            scenario.Get.Url("/api/vaults/no-such-vault/mail/link-job");
            scenario.StatusCodeShouldBe(404);
        });
    }

    private static object Old(string id, params string[] subjects) => new { id, name = id, kind = MailboxKinds.Imap, linkJobSubjects = subjects };

    // The `mail` value as PowerLoom stored it before the vault had a link job.
    private Task StoreOldSettingsAsync(params object[] mailboxes) => StoreAsync(new { mailboxes });

    private async Task StoreAsync(object? value)
    {
        using var scope = host.Host.Services.CreateScope();

        await VaultSettings.SaveAsync(scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>(), PowerLoomHost.Vault, StoredKey, value, CancellationToken.None);
    }

    private async Task<LinkJob> ReadFromStoreAsync()
    {
        using var scope = host.Host.Services.CreateScope();
        var settings = await scope.ServiceProvider.GetRequiredService<MailSettingsStore>().ReadAsync(PowerLoomHost.Vault, CancellationToken.None);

        return settings.LinkJob!;
    }

    private async Task ForgetSettingsAsync()
    {
        using var scope = host.Host.Services.CreateScope();

        await VaultSettings.DeleteAsync(scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>(), PowerLoomHost.Vault, StoredKey, CancellationToken.None);
    }

    private async Task<string> StoredAsync()
    {
        using var scope = host.Host.Services.CreateScope();

        return (await VaultSettings.ReadRawAsync(scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>(), PowerLoomHost.Vault, StoredKey, CancellationToken.None))!;
    }

    private async Task<LinkJobSummary> ReadAsync() => (await host.Host.GetAsJson<LinkJobSummary>(LinkJobPath))!;

    private async Task<LinkJobSummary> SaveAsync(SaveLinkJobRequest request) => (await host.Host.PutJson(request, LinkJobPath).Receive<LinkJobSummary>())!;
}
