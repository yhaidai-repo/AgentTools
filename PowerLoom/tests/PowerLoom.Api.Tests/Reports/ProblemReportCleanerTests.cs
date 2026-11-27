using Microsoft.Extensions.DependencyInjection;
using PowerLoom.Features.Cleanup;
using PowerLoom.Features.Cleanup.Models;
using PowerLoom.MailIntegration.Features.Reports;

namespace PowerLoom.Api.Tests.Reports;

[Collection(PowerLoomCollection.Name)]
public sealed class ProblemReportCleanerTests(PowerLoomHost host) : IAsyncLifetime
{
    private readonly ProblemReportTestSetup setup = new(host);

    public async Task InitializeAsync()
    {
        await setup.ResetAsync();
        setup.UseReportAddress(ProblemReportTestSetup.ReportAddress);
        await setup.ConnectAccountAsync();
    }

    public Task DisposeAsync() => setup.ResetAsync();

    [Fact]
    public async Task Unsent_drafts_older_than_a_day_go_with_their_files_and_sent_and_newer_ones_stay()
    {
        var expired = await setup.DraftAsync(("run.log", "text/plain", new byte[1000]));
        var recent = await setup.DraftAsync();
        var sent = await setup.DraftAsync();
        using var delivered = await setup.SendAsync(sent.Id);

        await setup.AgeAsync(expired.Id, TimeSpan.FromHours(25));
        await setup.AgeAsync(recent.Id, TimeSpan.FromHours(23));
        await setup.AgeAsync(sent.Id, TimeSpan.FromHours(25));

        var result = await CleanAsync(dryRun: false);
        var left = await setup.StoredAsync();

        var action = Assert.Single(result.Actions);

        Assert.True(action.Deleted);
        Assert.Contains(expired.Id.ToString(), action.Target);
        Assert.Equal(expired.Text.Length + 1000, action.Bytes);
        Assert.Equal([recent.Id, sent.Id], left.Select(report => report.Id));
    }

    [Fact]
    public async Task A_dry_run_lists_the_draft_and_keeps_it()
    {
        var expired = await setup.DraftAsync();

        await setup.AgeAsync(expired.Id, TimeSpan.FromHours(25));

        var result = await CleanAsync(dryRun: true);

        Assert.False(Assert.Single(result.Actions).Deleted);
        Assert.Single(await setup.StoredAsync());
    }

    [Fact]
    public async Task Another_vault_s_cleanup_leaves_the_draft()
    {
        var expired = await setup.DraftAsync();

        await setup.AgeAsync(expired.Id, TimeSpan.FromHours(25));

        var result = await CleanAsync(dryRun: false, vault: "another-vault");

        Assert.Empty(result.Actions);
        Assert.Single(await setup.StoredAsync());
    }

    // The cleaner the cleanup job gets, from the app's registrations.
    private async Task<CleanerResult> CleanAsync(bool dryRun, string vault = PowerLoomHost.Vault)
    {
        using var scope = host.Host.Services.CreateScope();
        var cleaner = scope.ServiceProvider.GetServices<IArtefactCleaner>().Single(found => found.Store == SentProblemReportDraftsCleaner.StoreName);
        var context = new CleanupContext(vault, new CleanupSettings { DryRun = dryRun }, DateTimeOffset.UtcNow);

        return await cleaner.CleanAsync(context, CancellationToken.None);
    }
}
