using Alba;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using PowerLoom.AdoIntegration.Settings;
using PowerLoom.Features.Status;
using PowerLoom.Features.Status.Models;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;
using PowerLoom.Persistence.Enums;
using PowerLoom.Persistence.Runs;
using PowerLoom.Persistence.Settings;

namespace PowerLoom.Api.Tests.Status;

[Collection(PowerLoomCollection.Name)]
public sealed class SyncFailureWarningsTests(PowerLoomHost host) : IAsyncLifetime
{
    private const string Hint = "Sign in to dev.azure.com in your browser (Authenticator), then press Sync now.";

    private static readonly DateTime FirstStart = new(2026, 12, 1, 8, 0, 0, DateTimeKind.Utc);

    private readonly string _vault = $"warnings-{Guid.NewGuid():N}";

    public async Task InitializeAsync()
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        db.Vaults.Add(new Vault { Name = _vault, Features = "{}", CreatedAt = DateTime.UtcNow });
        await db.SaveChangesAsync();
        await SaveAdoAsync(enabled: true);
    }

    public async Task DisposeAsync()
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        await db.AgentRuns.Where(run => run.Input == _vault).ExecuteDeleteAsync();
        await VaultSettings.DeleteAsync(db, _vault, "ado", CancellationToken.None);
        await db.Vaults.Where(vault => vault.Name == _vault).ExecuteDeleteAsync();
    }

    [Fact]
    public async Task One_failure_gives_no_warning_and_a_second_one_names_the_vault_sync_start_and_first_error_line()
    {
        await AddRunAsync(JobStages.PullRequests, 0, RunOutcome.Failed, "first refusal");

        Assert.Empty(await WarningsAsync());

        await AddRunAsync(JobStages.PullRequests, 15, RunOutcome.Failed, "ADO answered 500\r\nat Somewhere");

        var warning = Assert.Single(await WarningsAsync());

        Assert.Equal((AttentionRules.SyncComponent, StateLevel.Degraded), (warning.Component, warning.Severity));
        Assert.Equal($"Sync failing: Azure DevOps pull requests of {_vault} since 2026-12-01 08:00:00Z. ADO answered 500", warning.Message);
    }

    [Fact]
    public async Task A_successful_run_clears_the_warning_and_the_count_starts_again()
    {
        await AddRunAsync(JobStages.PullRequests, 0, RunOutcome.Failed, "down");
        await AddRunAsync(JobStages.PullRequests, 15, RunOutcome.Failed, "down");
        await AddRunAsync(JobStages.PullRequests, 30, RunOutcome.Success, null);
        await AddRunAsync(JobStages.PullRequests, 45, RunOutcome.Failed, "down again");

        Assert.Empty(await WarningsAsync());
    }

    [Fact]
    public async Task A_conditional_access_refusal_says_how_to_sign_in()
    {
        await AddRunAsync(JobStages.PullRequests, 0, RunOutcome.Failed, "VS403463: conditional access");
        await AddRunAsync(JobStages.PullRequests, 15, RunOutcome.Failed, "VS403463: conditional access");

        var warning = Assert.Single(await WarningsAsync());

        Assert.EndsWith($"VS403463: conditional access {Hint}", warning.Message);
    }

    [Fact]
    public async Task The_status_warns_for_pbi_and_pull_request_syncs_and_the_reviews_page_only_for_pull_requests()
    {
        await AddRunAsync(JobStages.Sync, 0, RunOutcome.Failed, "pbi down");
        await AddRunAsync(JobStages.Sync, 15, RunOutcome.Failed, "pbi down");
        await AddRunAsync(JobStages.PullRequests, 0, RunOutcome.Failed, "pr down");
        await AddRunAsync(JobStages.PullRequests, 15, RunOutcome.Failed, "pr down");

        var status = await host.Host.GetAsJson<SystemStatus>($"/api/status?vault={_vault}");
        var shown = status!.Attention.Where(item => item.Component == AttentionRules.SyncComponent).Select(item => item.Message).ToList();

        Assert.Equal(2, shown.Count);
        Assert.Contains(shown, message => message.Contains("Azure DevOps PBIs"));
        Assert.Contains("pr down", Assert.Single(await WarningsAsync()).Message);
    }

    [Fact]
    public async Task A_vault_with_azure_devops_switched_off_has_no_warning()
    {
        await AddRunAsync(JobStages.PullRequests, 0, RunOutcome.Failed, "down");
        await AddRunAsync(JobStages.PullRequests, 15, RunOutcome.Failed, "down");
        await SaveAdoAsync(enabled: false);

        Assert.Empty(await WarningsAsync());
    }

    private async Task<List<Attention>> WarningsAsync()
    {
        return (await host.Host.GetAsJson<List<Attention>>($"/api/status/pull-request-sync-failures?vault={_vault}"))!;
    }

    private async Task AddRunAsync(string stage, int minutesAfterFirst, RunOutcome outcome, string? error)
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();
        var started = FirstStart.AddMinutes(minutesAfterFirst);

        db.AgentRuns.Add(new AgentRun { Stage = stage, Input = _vault, Outcome = outcome, Error = error, StartedAt = started, EndedAt = started.AddSeconds(5) });
        await db.SaveChangesAsync();
    }

    private async Task SaveAdoAsync(bool enabled)
    {
        using var scope = host.Host.Services.CreateScope();

        await scope.ServiceProvider.GetRequiredService<AdoSettingsStore>().SaveAdoAsync(_vault, new AdoSettings { Enabled = enabled, OrgUrl = "https://dev.azure.com/org", Project = "proj", Team = "Team", User = "sam@x.io", Pat = "token" }, CancellationToken.None);
    }
}
