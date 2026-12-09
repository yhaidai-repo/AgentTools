using System.Text.Json;
using Alba;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using PowerLoom.AdoIntegration.Features.SyncPbis.Models;
using PowerLoom.AdoIntegration.Settings;
using PowerLoom.Api.Tests.Ado;
using PowerLoom.Api.Tests.Probes;
using PowerLoom.Contracts;
using PowerLoom.Contracts.Imports;
using PowerLoom.Features.ImportSources.Models;
using PowerLoom.MailIntegration.Client.Models;
using PowerLoom.MailIntegration.Features.LinkJobs.Models;
using PowerLoom.MailIntegration.Settings;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;
using PowerLoom.Persistence.Settings;

namespace PowerLoom.Api.Tests.Mail;

// The mail sync keeps the link job (plan AD): ADO work item links in a mail sync those PBIs and each new one raises New PBI, as the folder
// import did; a mail that links nothing is not a PBI import.
[Collection(PowerLoomCollection.Name)]
public sealed class MailLinkJobTests(PowerLoomHost host) : IAsyncLifetime
{
    private const int LinkedPbi = 52101;
    private const int StartedPbi = 52102;
    private const string LinkJobPath = $"/api/vaults/{PowerLoomHost.Vault}/mail/link-job";

    private readonly MailTestKit _kit = new(host);

    public async Task InitializeAsync()
    {
        await _kit.SeedAgentAsync();
        await SyncTestState.ResetAsync(host);
    }

    public async Task DisposeAsync()
    {
        await _kit.CleanAsync();
        await SyncTestState.ForgetPbisAsync(host, LinkedPbi, StartedPbi);
        await SyncTestState.ResetAsync(host);

        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        await db.PbiImports.Where(row => row.Source == "mail").ExecuteDeleteAsync();
        await db.FlowTriggerEvents.Where(row => row.Trigger == FlowTriggers.NewPbi && (row.SubjectKey == LinkedPbi.ToString() || row.SubjectKey == StartedPbi.ToString())).ExecuteDeleteAsync();
    }

    [Fact]
    public async Task A_link_in_a_mail_syncs_the_pbi_and_raises_it_as_new_and_the_import_is_recorded_as_a_mail()
    {
        await ConfigureAdoAsync();
        Ado().WorkItems.Add(WorkItemMapperTests.Item(LinkedPbi, 1, """{"System.WorkItemType":"Product Backlog Item","System.Title":"From a mail","System.State":"New","System.IterationPath":"proj\\Sprint 9"}"""));
        Ado().WorkItems.Add(WorkItemMapperTests.Item(StartedPbi, 1, """{"System.WorkItemType":"Product Backlog Item","System.Title":"Started already","System.State":"Active"}"""));

        var (connection, mailbox) = await _kit.ConnectAsync(MailboxKinds.Gmail);

        await _kit.ChooseLinkJobAsync(connection.Id);
        await _kit.TrustAsync("pat@vendor.test");
        await _kit.SyncAsync();

        var withLinks = mailbox.Add("Sprint Planning: please look", "pat@vendor.test", "text", DateTimeOffset.UtcNow, $"""<a href="https://dev.azure.com/org/proj/_workitems/edit/{LinkedPbi}">PBI</a> <a href="https://dev.azure.com/org/proj/_workitems/edit/{StartedPbi}">another</a>""");
        var session = await _kit.SyncAsync();

        Assert.Equal([LinkedPbi.ToString()], session.Sent.MessagesOf<SyncTriggerRaised>().Where(raised => raised.Trigger == FlowTriggers.NewPbi).Select(raised => raised.SubjectKey).Distinct());

        var import = Assert.Single(await ImportsAsync());
        var results = JsonSerializer.Deserialize<List<PbiImportResult>>(import.Results, new JsonSerializerOptions(JsonSerializerDefaults.Web))!;

        Assert.Equal(($"{connection.Id}:{withLinks.MessageId}", "Sprint Planning: please look", "pat@vendor.test"), (import.SourceRef, import.Title, import.Sender));
        Assert.Contains(new PbiImportResult(LinkedPbi, "raised"), results);
        Assert.Contains(results, result => result.AdoId == StartedPbi && result.Outcome == "refused");
        Assert.Equal(MailStatuses.Handled, Assert.Single(await _kit.MessagesAsync(connection.Id)).Status);
    }

    [Fact]
    public async Task A_mail_without_a_work_item_link_is_handled_without_touching_azure_devops()
    {
        await ConfigureAdoAsync();

        var (connection, mailbox) = await _kit.ConnectAsync(MailboxKinds.Imap);
        var asked = Ado().WorkItems.Count;

        await _kit.ChooseLinkJobAsync(connection.Id);
        await _kit.TrustAsync("pat@vendor.test");
        await _kit.SyncAsync();
        mailbox.Add("Lunch?", "pat@vendor.test", "see https://example.com/page/_other/1", DateTimeOffset.UtcNow);
        await _kit.SyncAsync();

        Assert.Empty(await ImportsAsync());
        Assert.Equal(MailStatuses.Handled, Assert.Single(await _kit.MessagesAsync(connection.Id)).Status);
        Assert.Equal(asked, Ado().WorkItems.Count);
    }

    [Fact]
    public async Task Without_azure_devops_settings_the_link_job_is_skipped_and_the_mail_is_still_handled()
    {
        await ConfigureAdoAsync(configured: false);

        var (connection, mailbox) = await _kit.ConnectAsync(MailboxKinds.Microsoft365);

        await _kit.ChooseLinkJobAsync(connection.Id);
        await _kit.TrustAsync("pat@vendor.test");
        await _kit.SyncAsync();
        mailbox.Add("Backlog Refinement look", "pat@vendor.test", "text", DateTimeOffset.UtcNow, $"""<a href="https://dev.azure.com/org/proj/_workitems/edit/{LinkedPbi}">PBI</a>""");
        await _kit.SyncAsync();

        Assert.Empty(await ImportsAsync());

        var row = Assert.Single(await _kit.MessagesAsync(connection.Id));

        Assert.Equal((MailStatuses.Handled, 1), (row.Status, row.Attempts));
    }

    [Theory]
    [InlineData("Newsletter with a work item link")]
    [InlineData("sprint planning notes", true)]
    public async Task The_link_job_follows_links_only_in_mails_whose_subject_it_lists_and_not_when_the_list_is_empty(string subject, bool listIsEmpty = false)
    {
        await ConfigureAdoAsync();

        var (connection, mailbox) = await _kit.ConnectAsync(MailboxKinds.Gmail);
        var flow = await _kit.SaveFlowAsync("Separate", new MailTriggerFilter(null, "link"));

        await _kit.ChooseLinkJobAsync(connection.Id);

        if (listIsEmpty)
            await host.Host.PutJson(new SaveLinkJobRequest(connection.Id, []), LinkJobPath).Receive<LinkJobSummary>();

        await _kit.TrustAsync("pat@vendor.test");
        await _kit.SyncAsync();
        mailbox.Add(subject + " link", "pat@vendor.test", "text", DateTimeOffset.UtcNow, $"""<a href="https://dev.azure.com/org/proj/_workitems/edit/{LinkedPbi}">PBI</a>""");
        await _kit.SyncAsync();

        Assert.Empty(await ImportsAsync());
        Assert.False(await ExistsAsync(LinkedPbi));
        Assert.Single(await _kit.ExecutionsAsync(flow));
    }

    [Fact]
    public void The_default_subjects_are_the_ones_the_outlook_exporter_took()
    {
        Assert.Equal(["Backlog Refinement", "Sprint Planning"], LinkJob.DefaultSubjects);
        Assert.True(new LinkJob().SubjectIsListed("Re: BACKLOG refinement of 12 Nov"));
        Assert.False(new LinkJob().SubjectIsListed("Pipeline failed"));
        Assert.False(new LinkJob { Subjects = [] }.SubjectIsListed("Backlog Refinement"));
    }

    [Fact]
    public async Task The_link_job_reads_only_the_chosen_mailbox()
    {
        await ConfigureAdoAsync();
        Ado().WorkItems.Add(WorkItemMapperTests.Item(LinkedPbi, 1, """{"System.WorkItemType":"Product Backlog Item","System.Title":"From a mail","System.State":"New"}"""));

        var (chosen, chosenMailbox) = await _kit.ConnectAsync(MailboxKinds.Gmail);
        var (_, otherMailbox) = await _kit.ConnectAsync(MailboxKinds.Imap);

        await _kit.ChooseLinkJobAsync(chosen.Id);
        await _kit.TrustAsync("pat@vendor.test");
        await _kit.SyncAsync();
        AddLinkedMail(otherMailbox);
        await _kit.SyncAsync();

        Assert.Empty(await ImportsAsync());

        var read = AddLinkedMail(chosenMailbox);

        await _kit.SyncAsync();

        Assert.Equal($"{chosen.Id}:{read.MessageId}", Assert.Single(await ImportsAsync()).SourceRef);
    }

    [Fact]
    public async Task A_link_mail_from_an_untrusted_sender_imports_nothing()
    {
        await ConfigureAdoAsync();
        Ado().WorkItems.Add(WorkItemMapperTests.Item(LinkedPbi, 1, """{"System.WorkItemType":"Product Backlog Item","System.Title":"From a mail","System.State":"New"}"""));

        var (connection, mailbox) = await _kit.ConnectAsync(MailboxKinds.Gmail);

        await _kit.ChooseLinkJobAsync(connection.Id);
        await _kit.SyncAsync();
        AddLinkedMail(mailbox);
        await _kit.SyncAsync();

        Assert.Empty(await ImportsAsync());
        Assert.False(await ExistsAsync(LinkedPbi));
        Assert.Equal(MailStatuses.Handled, Assert.Single(await _kit.MessagesAsync(connection.Id)).Status);
    }

    [Fact]
    public async Task A_link_mail_from_a_trusted_sender_imports()
    {
        await ConfigureAdoAsync();
        Ado().WorkItems.Add(WorkItemMapperTests.Item(LinkedPbi, 1, """{"System.WorkItemType":"Product Backlog Item","System.Title":"From a mail","System.State":"New"}"""));

        var (connection, mailbox) = await _kit.ConnectAsync(MailboxKinds.Gmail);

        await _kit.ChooseLinkJobAsync(connection.Id);
        await _kit.TrustAsync("pat@vendor.test");
        await _kit.SyncAsync();
        AddLinkedMail(mailbox);
        await _kit.SyncAsync();

        Assert.Single(await ImportsAsync());
        Assert.True(await ExistsAsync(LinkedPbi));
    }

    [Fact]
    public async Task A_vault_with_no_chosen_mailbox_runs_no_link_job()
    {
        await ConfigureAdoAsync();

        var (connection, mailbox) = await _kit.ConnectAsync(MailboxKinds.Gmail);

        await _kit.SyncAsync();
        AddLinkedMail(mailbox);
        await _kit.SyncAsync();

        Assert.Empty(await ImportsAsync());
        Assert.Equal(MailStatuses.Handled, Assert.Single(await _kit.MessagesAsync(connection.Id)).Status);
    }

    [Fact]
    public async Task Removing_the_chosen_mailbox_turns_the_link_job_off_and_keeps_its_id_for_the_page()
    {
        await ConfigureAdoAsync();

        var (chosen, _) = await _kit.ConnectAsync(MailboxKinds.Gmail);
        var (_, otherMailbox) = await _kit.ConnectAsync(MailboxKinds.Imap);

        await _kit.ChooseLinkJobAsync(chosen.Id);
        await _kit.TrustAsync("pat@vendor.test");
        await _kit.SyncAsync();
        await host.Host.Scenario(scenario =>
        {
            scenario.Delete.Url($"/api/vaults/{PowerLoomHost.Vault}/mail/mailboxes/{chosen.Id}");
            scenario.StatusCodeShouldBeOk();
        });
        AddLinkedMail(otherMailbox);
        await _kit.SyncAsync();

        var job = await host.Host.GetAsJson<LinkJobSummary>(LinkJobPath);

        Assert.Empty(await ImportsAsync());
        Assert.Equal(chosen.Id, job!.MailboxId);
    }

    [Fact]
    public async Task The_mail_sync_records_each_mailbox_as_a_source_for_the_pages()
    {
        var (_, mailbox) = await _kit.ConnectAsync(MailboxKinds.Imap, name: "Work imap");

        await _kit.SyncAsync();
        mailbox.Add("Hello", "pat@vendor.test", "text", DateTimeOffset.UtcNow);
        await _kit.SyncAsync();

        using var scope = host.Host.Services.CreateScope();
        var status = await VaultSettings.ReadAsync<ImportRunStatus>(scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>(), PowerLoomHost.Vault, "importStatus", CancellationToken.None);

        Assert.True(status!.Configured);
        Assert.Contains(new ImportSourceStatus("Work imap", 0, 0), status.Sources);
    }

    [Fact]
    public async Task A_vault_with_no_connected_mailbox_has_no_sources_left_from_an_earlier_status()
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        await VaultSettings.SaveAsync(db, PowerLoomHost.Vault, "importStatus", new ImportRunStatus(true, DateTime.UtcNow.AddDays(-30).ToString("O"), [new ImportSourceStatus("outlook", 0, 0)]), CancellationToken.None);
        await _kit.SyncAsync();

        var status = await VaultSettings.ReadAsync<ImportRunStatus>(db, PowerLoomHost.Vault, "importStatus", CancellationToken.None);

        Assert.False(status!.Configured);
        Assert.Empty(status.Sources);
    }

    private static MailRef AddLinkedMail(FakeMailbox mailbox)
    {
        return mailbox.Add("Sprint Planning", "pat@vendor.test", "text", DateTimeOffset.UtcNow, $"""<a href="https://dev.azure.com/org/proj/_workitems/edit/{LinkedPbi}">PBI</a>""");
    }

    private async Task<bool> ExistsAsync(int adoId)
    {
        using var scope = host.Host.Services.CreateScope();

        return await scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>().WorkItems.AnyAsync(row => row.AdoId == adoId);
    }

    private FakeAdoClient Ado() => host.Host.Services.GetRequiredService<FakeAdoClientFactory>().Client;

    private async Task ConfigureAdoAsync(bool configured = true)
    {
        using var scope = host.Host.Services.CreateScope();
        var store = scope.ServiceProvider.GetRequiredService<AdoSettingsStore>();
        var settings = configured ? new AdoSettings { Enabled = true, OrgUrl = "https://dev.azure.com/org", Project = "proj", Team = "Team", User = "sam@x.io", Pat = "token" } : new AdoSettings();

        await store.SaveAdoAsync(PowerLoomHost.Vault, settings, CancellationToken.None);
    }

    private async Task<List<PbiImport>> ImportsAsync()
    {
        using var scope = host.Host.Services.CreateScope();

        return await scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>().PbiImports.AsNoTracking().Where(row => row.Source == "mail").ToListAsync();
    }
}
