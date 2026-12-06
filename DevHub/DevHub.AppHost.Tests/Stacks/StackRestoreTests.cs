using DevHub.AppHost.Tests.Support;
using DevSecrets.DevHub.Models;
using DevSecrets.DevHub.Sources;
using DevSecrets.DevHub.Stacks;
using Microsoft.AspNetCore.Http;

namespace DevHub.AppHost.Tests.Stacks;

// The owner's start on another branch restarts the AppHost there and restores what the stack ran and its switch choices.
public sealed class StackRestoreTests : IDisposable
{
    private const string Branch = "feature/x";

    private readonly StackHarness _harness = new();

    public StackRestoreTests()
    {
        _harness.Git.Git(_harness.Git.HostRepo, "branch", Branch);
    }

    private string Worktree => BranchWorktrees.PathFor(_harness.Git.HostRepo, Branch);

    [Fact]
    public async Task The_owners_start_on_a_branch_restarts_there_and_restores_services_and_switches()
    {
        await _harness.StartAsync(StackHarness.Request("api"));
        await SwitchAsync("api", "orders", "dev");
        _harness.Cli.ClearCalls();

        var status = await _harness.StartAsync(StackHarness.Request("worker") with { Branch = Branch });

        Assert.Equal(StackPhase.Ready, status.Phase);
        Assert.Equal(Branch, status.Branch);
        Assert.Equal(["api", "worker"], status.RequestedServices);
        Assert.Equal(["api", "broker", "worker"], status.Services.Select(service => service.Name));
        Assert.Equal("dev", status.Services[0].Targets["orders"]);
        Assert.Equal(
            [
                "resource api stop [shop]", "resource broker stop [shop]", "stop [shop]",
                "start [shop]", "resource api switch-orders [shop]",
                "resource broker start [shop]", "resource api start [shop]", "resource worker start [shop]"
            ],
            _harness.Cli.Commands.Select(call => call.Replace(" --value dev", "")));
        Assert.Contains(Worktree.Replace("\\", "\\\\"), _harness.Cli.StartEnvironments[^1]["DEVHUB_REPOS"]);
        Assert.True(File.Exists(Path.Combine(Worktree, "a.txt")));
    }

    [Fact]
    public async Task The_same_start_again_is_refused()
    {
        await _harness.StartAsync(StackHarness.Request("api"));

        var result = await _harness.Stacks.StartAsync(StackHarness.Request("api"), CancellationToken.None);

        Assert.Equal(StatusCodes.Status409Conflict, result.StatusCode);
    }

    [Theory]
    [InlineData("someone-else")]
    [InlineData(null)]
    public async Task Another_owner_can_not_move_the_stack(string? owner)
    {
        await _harness.StartAsync(StackHarness.Request("api"));
        _harness.Cli.ClearCalls();

        var result = await _harness.Stacks.StartAsync(new StartStackRequest(["api"], Branch, null, owner), CancellationToken.None);

        Assert.Equal(StatusCodes.Status409Conflict, result.StatusCode);
        Assert.Empty(_harness.Cli.Commands);
    }

    [Fact]
    public async Task A_branch_that_can_not_be_found_leaves_the_running_stack_alone()
    {
        await _harness.StartAsync(StackHarness.Request("api"));
        _harness.Cli.ClearCalls();

        var status = await _harness.StartAsync(StackHarness.Request("api") with { Branch = "feature/missing", StrictBranch = true });

        Assert.Equal(StackPhase.Ready, status.Phase);
        Assert.Equal(1, status.ExitCode);
        Assert.Null(status.Branch);
        Assert.True(status.Running);
        Assert.Empty(_harness.Cli.Commands);
        Assert.Contains(status.Output, line => line.Contains("strict branch mode refuses fallback") && line.Contains("unchanged"));
    }

    [Fact]
    public async Task A_restart_with_an_imported_commit_builds_the_repo_from_it()
    {
        await _harness.StartAsync(StackHarness.Request("api"));

        var (bundle, sha) = _harness.Git.MakeRunnerBundle();
        var imported = await ImportAsync(bundle, sha);

        await _harness.StartAsync(StackHarness.Request("api") with { Sources = [new StackSource("shop", sha)] });

        Assert.Contains(imported.Path.Replace("\\", "\\\\"), _harness.Cli.StartEnvironments[^1]["DEVHUB_REPOS"]);
    }

    [Fact]
    public async Task An_import_while_the_stack_runs_never_touches_what_the_stack_builds_from()
    {
        var (bundle, sha) = _harness.Git.MakeRunnerBundle();
        var first = await ImportAsync(bundle, sha);

        await _harness.StartAsync(StackHarness.Request("api") with { Sources = [new StackSource("shop", sha)] });
        Directory.SetCreationTimeUtc(Path.GetDirectoryName(first.Path)!, DateTime.UtcNow.AddHours(-2));
        File.WriteAllText(Path.Combine(first.Path, "built.txt"), "output");

        var again = await ImportAsync(bundle, sha);

        Assert.Equal(first.Path, again.Path);
        Assert.True(File.Exists(Path.Combine(first.Path, "built.txt")));
    }

    [Fact]
    public async Task A_stop_ends_services_before_the_AppHost_forgets_the_stack_and_keeps_the_logs()
    {
        await _harness.StartAsync(StackHarness.Request("api"));
        _harness.Cli.ClearCalls();

        var stopped = await _harness.Stacks.StopAsync(null, StackHarness.Owner, CancellationToken.None);
        var status = await _harness.StatusAsync();
        var log = await _harness.Stacks.ReadLogAsync(null, "api", false, 10, CancellationToken.None);
        var errors = await _harness.Stacks.ReadLogAsync(null, "api", true, 10, CancellationToken.None);

        Assert.True(stopped.IsSuccess);
        Assert.Equal(["resource api stop [shop]", "resource broker stop [shop]", "stop [shop]"], _harness.Cli.Commands);
        Assert.Equal(StackPhase.Idle, status.Phase);
        Assert.False(status.Running);
        Assert.Null(status.Branch);
        Assert.Null(_harness.Shop.Desired.Load());
        Assert.Equal(["api out", "api err"], log.Value!.Lines);
        Assert.Equal(["api err"], errors.Value!.Lines);
    }

    [Fact]
    public async Task A_log_of_a_running_service_comes_from_the_AppHost()
    {
        await _harness.StartAsync(StackHarness.Request("api"));

        var log = await _harness.Stacks.ReadLogAsync(null, "api", true, 10, CancellationToken.None);
        var outside = await _harness.Stacks.ReadLogAsync(null, "worker", false, 10, CancellationToken.None);
        var unknown = await _harness.Stacks.ReadLogAsync(null, "../api", false, 10, CancellationToken.None);

        Assert.Equal(["api err"], log.Value!.Lines);
        Assert.Equal(StatusCodes.Status404NotFound, outside.StatusCode);
        Assert.Equal(StatusCodes.Status404NotFound, unknown.StatusCode);
    }

    [Fact]
    public async Task Only_the_owner_or_a_person_stops_the_stack()
    {
        await _harness.StartAsync(StackHarness.Request("api"));

        var refused = await _harness.Stacks.StopAsync(null, "someone-else", CancellationToken.None);
        var person = await _harness.Stacks.StopAsync(null, null, CancellationToken.None);

        Assert.Equal(StatusCodes.Status409Conflict, refused.StatusCode);
        Assert.True(person.IsSuccess);
        Assert.Equal(0, _harness.Cli.RunningAppHosts);
    }

    [Fact]
    public async Task A_stack_whose_time_is_up_is_stopped()
    {
        await _harness.StartAsync(StackHarness.Request("api") with { TtlMinutes = 10 });
        await _harness.StartAsync(new StartStackRequest(["site"], null, 60, "o", Project: "other"));

        _harness.Time.Advance(TimeSpan.FromMinutes(11));
        await _harness.Get<DevSecrets.DevHub.StackExpiryService>().StopExpiredAsync(CancellationToken.None);

        Assert.Equal(["other"], _harness.Stacks.GetSummaries().Select(summary => summary.Project));
        Assert.Equal(1, _harness.Cli.RunningAppHosts);
    }

    [Fact]
    public async Task A_restarted_DevHub_still_knows_whose_the_stack_is_and_until_when()
    {
        var before = await _harness.StartAsync(StackHarness.Request("api"));

        using var restarted = _harness.Restarted();
        var stacks = (DevSecrets.DevHub.StackService)restarted.GetService(typeof(DevSecrets.DevHub.StackService))!;
        var summaries = stacks.GetSummaries();
        var status = (await stacks.GetStatusAsync(null, CancellationToken.None)).Value!;
        var otherStart = await stacks.StartAsync(new StartStackRequest(["api"], Branch, null, "someone-else"), CancellationToken.None);
        var otherStop = await stacks.StopAsync(null, "someone-else", CancellationToken.None);

        Assert.Equal([new StackSummary("shop", StackPhase.Ready, StackHarness.Owner, before.ExpiresAt)], summaries);
        Assert.Equal(StackHarness.Owner, status.Owner);
        Assert.Equal(before.ExpiresAt, status.ExpiresAt);
        Assert.Equal(before.StartedAt, status.StartedAt);
        Assert.Equal(["api"], status.RequestedServices);
        Assert.Equal(["api", "broker"], status.Services.Select(service => service.Name));
        Assert.Equal(StatusCodes.Status409Conflict, otherStart.StatusCode);
        Assert.Equal(StatusCodes.Status409Conflict, otherStop.StatusCode);
    }

    [Fact]
    public async Task A_restarted_DevHub_stops_a_stack_whose_time_is_up_though_nobody_asked_about_it()
    {
        await _harness.StartAsync(new StartStackRequest(["site"], null, 10, "o", Project: "other"));

        using var restarted = _harness.Restarted();
        var expiry = (DevSecrets.DevHub.StackExpiryService)restarted.GetService(typeof(DevSecrets.DevHub.StackExpiryService))!;

        _harness.Time.Advance(TimeSpan.FromMinutes(11));
        await expiry.StopExpiredAsync(CancellationToken.None);

        Assert.Equal(0, _harness.Cli.RunningAppHosts);
        Assert.Null(_harness.Stack("other").Desired.Load());
    }

    [Fact]
    public async Task A_stop_by_another_owner_is_refused_when_the_stack_became_someones_while_it_waited()
    {
        await _harness.Shop.Gate.WaitAsync(CancellationToken.None);

        var stop = _harness.Stacks.StopAsync(null, "someone-else", CancellationToken.None);

        _harness.Shop.Tracker.Restore(new StackOperation(StackPhase.Ready, ["api"], null, null, null, null, StackHarness.Owner));
        _harness.Shop.Gate.Release();

        Assert.Equal(StatusCodes.Status409Conflict, (await stop).StatusCode);
        Assert.Empty(_harness.Cli.Commands);
    }

    private async Task<ImportedSource> ImportAsync(string bundle, string sha)
    {
        await using var stream = File.OpenRead(bundle);

        var result = await _harness.Get<SourceImporter>().ImportAsync("shop", _harness.Git.BaseSha, sha, stream, CancellationToken.None);

        Assert.True(result.IsSuccess, result.Error);

        return result.Value!;
    }

    private async Task SwitchAsync(string service, string dependency, string target)
    {
        var call = new ServiceCall(service, null, StackHarness.Owner);
        var result = await _harness.Operations.SwitchAsync(call, new SwitchRequest(dependency, target), CancellationToken.None);

        Assert.True(result.IsSuccess, result.Error);
        await _harness.SettledAsync();
    }

    public void Dispose()
    {
        _harness.Dispose();
    }
}
