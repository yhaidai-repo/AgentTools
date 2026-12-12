using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using PowerLoom.AdoIntegration.Features.SyncPbis;
using PowerLoom.AdoIntegration.Features.SyncPullRequests;
using PowerLoom.AdoIntegration.Features.SyncRepositories;
using PowerLoom.Contracts;
using PowerLoom.GitHubIntegration.Features.SyncPullRequests;
using PowerLoom.GitHubIntegration.Features.SyncRepositories;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;
using PowerLoom.Persistence.Settings;
using Wolverine.Tracking;

namespace PowerLoom.Api.Tests.Scheduling;

// A vault whose stored settings are not an object makes every sync of it throw.
[Collection(PowerLoomCollection.Name)]
public sealed class SyncErrorPolicyTests(PowerLoomHost host)
{
    private static readonly TimeSpan Timeout = TimeSpan.FromSeconds(30);
    private static readonly TimeSpan LogFlush = TimeSpan.FromSeconds(2);

    [Theory]
    [InlineData(nameof(SyncPbis))]
    [InlineData(nameof(SyncPullRequests))]
    [InlineData(nameof(SyncRepositories))]
    [InlineData(nameof(SyncMail))]
    [InlineData(nameof(SyncGitHubPullRequests))]
    public async Task A_failed_sync_is_logged_once_and_dropped_instead_of_dead_lettered(string type)
    {
        var vault = await BreakSettingsAsync();
        var lastLogId = await LastLogIdAsync();
        var session = await PublishAsync(MessageOf(type, vault));

        Assert.Empty(session.MovedToErrorQueue.Envelopes());
        Assert.Single(session.Executed.Envelopes(), envelope => envelope.Message!.GetType().Name == type);

        var logged = await ErrorsSinceAsync(lastLogId);

        Assert.True(logged.Count == 1, string.Join("\n", logged.Select(entry => $"{entry.Message}")));
    }

    [Fact]
    public async Task Another_message_type_that_fails_still_goes_to_the_dead_letters()
    {
        var vault = await BreakSettingsAsync();
        var session = await PublishAsync(new SyncGitHubRepositories(vault));

        Assert.Single(session.MovedToErrorQueue.Envelopes());
    }

    [Fact]
    public async Task Only_a_pbi_sync_of_the_whole_vault_records_the_vault_on_its_run()
    {
        var vault = await BreakSettingsAsync();

        await PublishAsync(new SyncPbis(vault, null));
        await PublishAsync(new SyncPbis(vault, 990001));

        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        Assert.Equal(1, await db.AgentRuns.CountAsync(run => run.Input == vault));
    }

    private static object MessageOf(string type, string vault)
    {
        return type switch
        {
            nameof(SyncPbis) => new SyncPbis(vault, null),
            nameof(SyncPullRequests) => new SyncPullRequests(vault),
            nameof(SyncRepositories) => new SyncRepositories(vault),
            nameof(SyncMail) => new SyncMail(vault),
            _ => new SyncGitHubPullRequests(vault),
        };
    }

    private async Task<string> BreakSettingsAsync()
    {
        var vault = $"broken-{Guid.NewGuid():N}";

        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        foreach (var setting in new[] { "ado", "mail", "github" })
        {
            await VaultSettings.SaveAsync(db, vault, setting, "not an object", CancellationToken.None);
        }

        return vault;
    }

    private Task<ITrackedSession> PublishAsync(object message)
    {
        return host.Host.Services.TrackActivity().Timeout(Timeout).DoNotAssertOnExceptionsDetected().ExecuteAndWaitAsync(bus => bus.PublishAsync(message).AsTask());
    }

    private async Task<long> LastLogIdAsync()
    {
        await Task.Delay(LogFlush);

        using var scope = host.Host.Services.CreateScope();

        return await scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>().LogEntries.MaxAsync(entry => (long?)entry.Id) ?? 0;
    }

    private async Task<List<LogEntry>> ErrorsSinceAsync(long lastLogId)
    {
        await Task.Delay(LogFlush);

        using var scope = host.Host.Services.CreateScope();

        return await scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>().LogEntries.AsNoTracking().Where(entry => entry.Id > lastLogId && entry.Level == "error").ToListAsync();
    }
}
