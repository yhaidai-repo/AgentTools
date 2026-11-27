using System.Text.Json;
using DevHub.AppHost.Tests.Sources;
using DevHub.AppHost.Tests.Support;
using DevSecrets.DevHub;
using DevSecrets.DevHub.Models;
using DevSecrets.DevHub.Stacks;

namespace DevHub.AppHost.Tests.Stacks;

// The pieces with their own rules: planning, branch worktrees, the source identity and the worker restore scripts.
public sealed class StackPartTests : IDisposable
{
    private readonly StackHarness _harness = new();

    private GitFixture Git => _harness.Git;

    [Fact]
    public void Dependencies_come_before_what_needs_them_once_each()
    {
        var manifest = Manifest(("web", ["api", "bus"]), ("api", ["bus"]), ("bus", []));

        Assert.Equal(["bus", "api", "web"], StackPlanner.Closure(manifest, ["web", "api"]));
    }

    [Fact]
    public void A_request_for_the_same_place_is_no_move()
    {
        var config = new Dictionary<string, JsonElement> { ["api"] = JsonDocument.Parse("""{"a":1}""").RootElement };
        var desired = new DesiredStack { Branch = "x", Environment = "dev", Config = config, Sources = [new StackSource("shop", "abc")] };
        var same = new StartStackRequest(["web"], "x", 5, "o", "dev", Sources: [new StackSource("SHOP", "ABC")]);

        Assert.False(StackPlanner.IsAnotherPlace(desired, same));
        Assert.False(StackPlanner.IsAnotherPlace(desired, same with { Config = config }));
        Assert.True(StackPlanner.IsAnotherPlace(desired, same with { Branch = "y" }));
        Assert.True(StackPlanner.IsAnotherPlace(desired, same with { Environment = "local" }));
        Assert.True(StackPlanner.IsAnotherPlace(desired, same with { StrictBranch = true }));
        Assert.True(StackPlanner.IsAnotherPlace(desired, same with { Sources = null }));
        Assert.True(StackPlanner.IsAnotherPlace(desired, same with { Config = new() { ["api"] = JsonDocument.Parse("""{"a":2}""").RootElement } }));
    }

    [Fact]
    public async Task A_local_branch_gets_a_worktree_beside_the_checkout_and_is_reused()
    {
        Git.Git(Git.HostRepo, "branch", "feature/y");

        var first = await ResolveAsync("feature/y", strict: true);
        var second = await ResolveAsync("feature/y", strict: true);

        Assert.True(first.IsSuccess, first.Error);
        Assert.Equal(Path.GetFullPath(Path.Combine(Git.Root, "host-wt", "feature", "y")), first.Value);
        Assert.Equal(first.Value, second.Value);
        Assert.Equal("feature/y", Git.Git(first.Value!, "branch", "--show-current").Trim());
    }

    [Fact]
    public async Task A_branch_only_the_remote_has_is_tracked_in_a_worktree()
    {
        var remote = Path.Combine(Git.Root, "origin.git");

        Git.Git(Git.Root, "clone", "--bare", "--quiet", Git.HostRepo, remote);
        Git.Git(remote, "branch", "feature/remote", "main");
        Git.Git(Git.HostRepo, "remote", "add", "origin", remote);

        var found = await ResolveAsync("feature/remote", strict: true);

        Assert.True(found.IsSuccess, found.Error);
        Assert.Equal("feature/remote", Git.Git(found.Value!, "branch", "--show-current").Trim());
    }

    [Fact]
    public async Task A_missing_branch_falls_back_to_the_checkout_unless_strict()
    {
        var lines = new List<string>();
        var fallback = await new BranchWorktrees().ResolveAsync(Git.HostRepo, "nope", false, lines.Add, CancellationToken.None);
        var strict = await ResolveAsync("nope", strict: true);

        Assert.Equal(Git.HostRepo, fallback.Value);
        Assert.Contains("using the main checkout", Assert.Single(lines));
        Assert.False(strict.IsSuccess);
    }

    [Fact]
    public async Task The_build_identity_holds_only_while_the_source_is_what_the_hook_recorded()
    {
        await _harness.StartAsync(StackHarness.Request("api") with { StrictBranch = true });
        await RecordIdentityAsync("api");

        var recorded = await _harness.StatusAsync();

        File.WriteAllText(Path.Combine(Git.HostRepo, "a.txt"), "changed");

        var changed = await _harness.StatusAsync();

        Assert.True(recorded.StrictBranch);
        Assert.StartsWith(Git.BaseSha, recorded.BuildIdentity!["shop"]);
        Assert.Empty(changed.BuildIdentity!);
    }

    [Fact]
    public async Task A_strict_start_tells_each_resource_the_branch_its_source_is_on()
    {
        await _harness.StartAsync(StackHarness.Request("api") with { StrictBranch = true });

        var config = JsonDocument.Parse(File.ReadAllText(_harness.Cli.StartEnvironments[^1]["DEVHUB_CONFIG"])).RootElement;

        Assert.Equal("main", config.GetProperty("api").GetProperty("strictBranch").GetString());
        Assert.False(config.TryGetProperty("broker", out _));
    }

    [Fact]
    public async Task A_worker_configuration_its_hook_left_behind_is_restored_by_the_stop()
    {
        await _harness.StartAsync(StackHarness.Request("worker"));

        var written = Path.Combine(Git.Root, "workerConfigs.Development.json");
        var state = Path.Combine(_harness.Shop.Project.StackDir, "worker-config-worker.json");

        File.WriteAllText(written, "override");
        File.WriteAllText(state, JsonSerializer.Serialize(new { file = written, existed = false, published = true }));

        await _harness.Stacks.StopAsync(null, null, CancellationToken.None);

        Assert.False(File.Exists(written));
        Assert.False(File.Exists(state));
    }

    private Task<HubResult<string>> ResolveAsync(string branch, bool strict) =>
        new BranchWorktrees().ResolveAsync(Git.HostRepo, branch, strict, _ => { }, CancellationToken.None);

    // What the manifest's source identity hook does before a build.
    private async Task RecordIdentityAsync(string resource)
    {
        var environment = new Dictionary<string, string>
        {
            ["LOCAL_STACK_DIR"] = _harness.Shop.Project.StackDir,
            ["DEVHUB_RESOURCE_CONFIG"] = """{"strictBranch":"main"}""",
            ["DEV_SECRETS_STORE_DIR"] = _harness.Options.ProjectDir,
            ["DEV_SECRETS_VALUES_DIR"] = _harness.Options.ValuesDir
        };
        var output = await _harness.Get<ScriptRunner>().RunScriptAsync(
            "hooks/Write-SourceIdentity.ps1", ["-Repo", Git.HostRepo, "-Resource", resource], CancellationToken.None, environment);

        Assert.True(output.ExitCode == 0, string.Join('\n', output.Lines));
    }

    private static StackManifest Manifest(params (string Name, string[] DependsOn)[] resources) =>
        new(
            resources.ToDictionary(resource => resource.Name, resource => new PlannedResource(resource.Name, null, resource.DependsOn, [], false, [])),
            new Dictionary<string, string>(),
            null);

    public void Dispose() => _harness.Dispose();
}
