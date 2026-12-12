using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using PowerLoom.Api.Tests.Persistence;
using PowerLoom.Api.Tests.Probes;
using PowerLoom.GitHubIntegration.Client;
using PowerLoom.GitHubIntegration.Client.Models;
using PowerLoom.GitHubIntegration.Features.SyncPullRequests;
using PowerLoom.GitHubIntegration.Settings;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;
using PowerLoom.Persistence.Enums;

namespace PowerLoom.Api.Tests.GitHub;

[Collection(PowerLoomCollection.Name)]
public sealed class GitHubConditionalSyncTests(PowerLoomHost host)
{
    [Fact]
    public async Task Unchanged_list_keeps_the_review_and_leaves_the_rows_untouched()
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();
        var vault = $"github-etag-{Guid.NewGuid():N}";

        db.Vaults.Add(new Vault { Name = vault, Features = "{}" });
        db.Repos.Add(new Repo { Id = $"{vault}:demo", Vault = vault, Kind = RepoKind.Github, AdoProject = "synthetic", Name = "demo", RemoteUrl = "https://github.com/synthetic/demo.git", DefaultBranch = "main" });
        await db.SaveChangesAsync();

        var pr = new GitHubPullRequest("synthetic", "demo", 7, "A title", null, "sam", "feature/x", "head", "main", "base", false, [], DateTime.UtcNow, "https://github.com/synthetic/demo/pull/7");
        var client = new FakeGitHubClient();

        client.Pulls["synthetic/demo"] = [pr];
        client.ETags["synthetic/demo"] = "\"v1\"";

        var settings = new GitHubSettings { Enabled = true, Login = "sam", Token = "synthetic" };
        var sync = new GitHubPullRequestSync(db, new GitHubEtags());

        await sync.RunAsync(vault, settings, client, CancellationToken.None);

        var first = await db.PullRequests.AsNoTracking().SingleAsync(row => row.Vault == vault);
        var summary = await sync.RunAsync(vault, settings, client, CancellationToken.None);
        var second = await db.PullRequests.AsNoTracking().SingleAsync(row => row.Vault == vault);

        Assert.Equal([("synthetic/demo", (string?)null), ("synthetic/demo", "\"v1\"")], client.OpenListRequests);
        Assert.Contains("1 GitHub PR(s)", summary);
        Assert.Contains("0 new review(s), 0 closed", summary);
        Assert.True(second.SyncedAt > first.SyncedAt);
        Assert.True(second.IsListed);
    }

    [Fact]
    public async Task Another_vault_does_not_reuse_a_cached_list()
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();
        var suffix = Guid.NewGuid().ToString("N");
        var vaults = new[] { $"github-etag-a-{suffix}", $"github-etag-b-{suffix}" };

        foreach (var vault in vaults)
        {
            db.Vaults.Add(new Vault { Name = vault, Features = "{}" });
            db.Repos.Add(new Repo { Id = $"{vault}:demo", Vault = vault, Kind = RepoKind.Github, AdoProject = "synthetic", Name = "demo", RemoteUrl = "https://github.com/synthetic/demo.git", DefaultBranch = "main" });
        }

        await db.SaveChangesAsync();

        var client = new FakeGitHubClient();

        client.ETags["synthetic/demo"] = "\"v1\"";

        var settings = new GitHubSettings { Enabled = true, Login = "sam", Token = "synthetic" };
        var sync = new GitHubPullRequestSync(db, new GitHubEtags());

        await sync.RunAsync(vaults[0], settings, client, CancellationToken.None);
        await sync.RunAsync(vaults[1], settings, client, CancellationToken.None);

        Assert.Equal([("synthetic/demo", (string?)null), ("synthetic/demo", (string?)null)], client.OpenListRequests);
    }

    [Fact]
    public async Task Moved_etag_reads_the_new_list_and_closes_the_gone_review()
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();
        var vault = $"github-etag-{Guid.NewGuid():N}";

        db.Vaults.Add(new Vault { Name = vault, Features = "{}" });
        db.Repos.Add(new Repo { Id = $"{vault}:demo", Vault = vault, Kind = RepoKind.Github, AdoProject = "synthetic", Name = "demo", RemoteUrl = "https://github.com/synthetic/demo.git", DefaultBranch = "main" });
        await db.SaveChangesAsync();

        var pr = new GitHubPullRequest("synthetic", "demo", 8, "A title", null, "sam", "feature/y", "head", "main", "base", false, [], DateTime.UtcNow, "https://github.com/synthetic/demo/pull/8");
        var client = new FakeGitHubClient();

        client.Pulls["synthetic/demo"] = [pr];
        client.ETags["synthetic/demo"] = "\"v1\"";

        var settings = new GitHubSettings { Enabled = true, Login = "sam", Token = "synthetic" };
        var sync = new GitHubPullRequestSync(db, new GitHubEtags());

        await sync.RunAsync(vault, settings, client, CancellationToken.None);

        client.Pulls["synthetic/demo"] = [];
        client.ETags["synthetic/demo"] = "\"v2\"";

        var summary = await sync.RunAsync(vault, settings, client, CancellationToken.None);

        Assert.Contains("0 GitHub PR(s)", summary);
        Assert.Contains("1 closed", summary);
        Assert.False((await db.PullRequests.AsNoTracking().SingleAsync(row => row.Vault == vault)).IsListed);
    }
}
