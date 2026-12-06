using DevHub.AppHost.Tests.Support;
using DevSecrets.DevHub.Models;
using DevSecrets.DevHub.Stacks;
using Microsoft.AspNetCore.Http;
using System.Text.Json;

namespace DevHub.AppHost.Tests.Stacks;

// A start through StackService, the real driver and the fake CLI.
public sealed class StackStartTests : IDisposable
{
    private readonly StackHarness _harness = new();

    [Fact]
    public async Task A_start_runs_the_AppHost_and_starts_what_the_services_depend_on_first()
    {
        var status = await _harness.StartAsync(StackHarness.Request("api"));

        Assert.Equal(["start [shop]", "resource broker start [shop]", "resource api start [shop]"], _harness.Cli.Commands);
        Assert.Equal(StackPhase.Ready, status.Phase);
        Assert.Equal(0, status.ExitCode);
        Assert.True(status.Running);
        Assert.Equal("shop", status.Project);
        Assert.Equal("dev", status.Environment);
        Assert.Equal(StackHarness.Owner, status.Owner);
        Assert.Equal(["api"], status.RequestedServices);
    }

    [Fact]
    public async Task The_status_names_only_the_stacks_services_in_the_compact_shape()
    {
        var status = await _harness.StartAsync(StackHarness.Request("api"));

        Assert.Equal(["api", "broker"], status.Services.Select(service => service.Name));

        var api = status.Services[0];

        Assert.True(api.Running);
        Assert.Equal("https://localhost:6101", api.Url);
        Assert.Equal("Healthy", api.Health);
        Assert.Null(api.Workers);
        Assert.Null(api.Log);
        Assert.Equal("http://localhost/broker", status.Services[1].Url);
    }

    [Fact]
    public async Task The_AppHost_is_told_where_its_inputs_are_and_never_a_secret_or_the_token()
    {
        await _harness.StartAsync(StackHarness.Request("api"));

        var environment = Assert.Single(_harness.Cli.StartEnvironments);

        Assert.Equal(Path.Combine(_harness.Options.ProjectDir, "manifest.json"), environment["DEVHUB_MANIFEST"]);
        Assert.Equal(_harness.Options.ValuesDir, environment["DEVHUB_VALUES_DIR"]);
        Assert.Equal(ToolFolder.Path, environment["DEVHUB_TOOL_DIR"]);
        Assert.Equal(_harness.Shop.Project.StackDir, environment["LOCAL_STACK_DIR"]);
        Assert.Equal(_harness.Options.ProjectDir, environment["DEV_SECRETS_STORE_DIR"]);
        Assert.DoesNotContain("DEVHUB_ENV", environment.Keys);
        Assert.DoesNotContain("DEVHUB_REPOS", environment.Keys);
        Assert.DoesNotContain(environment.Values, value => value.Contains(StackHarness.Secret) || value.Contains(_harness.Options.Token));
        Assert.DoesNotContain(StackHarness.Secret, File.ReadAllText(environment["DEVHUB_CONFIG"]));
        Assert.DoesNotContain(StackHarness.Secret, File.ReadAllText(Path.Combine(_harness.Shop.Project.StackDir, DesiredStateStore.FileName)));
    }

    [Fact]
    public async Task The_requested_profile_and_worker_configuration_reach_the_AppHost()
    {
        var config = new Dictionary<string, JsonElement> { ["worker"] = JsonDocument.Parse("""{"workers":{"Mail":{"RunAtStart":true}}}""").RootElement };

        var status = await _harness.StartAsync(new StartStackRequest(["worker"], null, null, StackHarness.Owner, "local", config));

        var environment = Assert.Single(_harness.Cli.StartEnvironments);

        Assert.Equal("local", environment["DEVHUB_ENV"]);
        Assert.Contains("\"Mail\"", File.ReadAllText(environment["DEVHUB_CONFIG"]));
        Assert.Equal(["Mail"], status.Services.Single().Workers!);
    }

    [Fact]
    public async Task A_service_that_does_not_become_ready_stops_everything_and_shows_its_log()
    {
        _harness.Cli.Failing.Add("api");

        var status = await _harness.StartAsync(StackHarness.Request("api"));

        Assert.Equal(StackPhase.Failed, status.Phase);
        Assert.Equal(1, status.ExitCode);
        Assert.False(status.Running);
        Assert.Equal(0, _harness.Cli.RunningAppHosts);
        Assert.Contains("Not ready: api (FailedToStart).", status.Output);
        Assert.Contains("  api err", status.Output);
        Assert.Null(_harness.Shop.Desired.Load());
    }

    [Fact]
    public async Task A_failed_AppHost_start_never_passes_on_the_dashboard_token()
    {
        _harness.Cli.StartFails = true;

        var status = await _harness.StartAsync(StackHarness.Request("api"));

        Assert.Equal(StackPhase.Failed, status.Phase);
        Assert.Contains("The AppHost did not start.", status.Output);
        Assert.Contains(status.Output, line => line.Contains("login?t=<hidden>"));
        Assert.DoesNotContain(status.Output, line => line.Contains(FakeAspireCli.DashboardToken));
    }

    [Fact]
    public async Task A_successful_start_passes_on_nothing_of_the_dashboard()
    {
        var status = await _harness.StartAsync(StackHarness.Request("api"));

        Assert.DoesNotContain(status.Output, line => line.Contains("login") || line.Contains(FakeAspireCli.DashboardToken));
    }

    [Fact]
    public async Task An_AppHost_that_comes_up_after_its_start_gave_up_is_stopped_before_the_stack_is_forgotten()
    {
        _harness.Cli.AppearsAfter = 3;

        var status = await _harness.StartAsync(StackHarness.Request("api"));

        Assert.Equal(StackPhase.Failed, status.Phase);
        Assert.Equal(["start [shop]", "stop [shop]"], _harness.Cli.Commands);
        Assert.Equal(0, _harness.Cli.RunningAppHosts);
        Assert.Null(_harness.Shop.Desired.Load());
    }

    [Fact]
    public async Task Every_stop_ends_what_still_runs_from_the_projects_AppHost_folder()
    {
        await _harness.StartAsync(StackHarness.Request("api"));
        _harness.Processes.Answer = new ProcessSweep(2, 0);

        var stopped = await _harness.Stacks.StopAsync(null, null, CancellationToken.None);

        Assert.Equal([_harness.Get<DevSecrets.DevHub.AppHosts.AppHostFolder>().RootOf("shop")], _harness.Processes.Swept);
        Assert.Contains("Ended 2 of 2 process(es) still running from the AppHost's folder.", stopped.Value!.Output);
        Assert.Null(_harness.Shop.Desired.Load());
    }

    [Fact]
    public async Task A_process_that_can_not_be_ended_keeps_the_stacks_state()
    {
        await _harness.StartAsync(StackHarness.Request("api"));
        _harness.Processes.Answer = new ProcessSweep(1, 1);

        var stopped = await _harness.Stacks.StopAsync(null, null, CancellationToken.None);

        Assert.Contains("The AppHost did not stop:", stopped.Value!.Output);
        Assert.NotNull(_harness.Shop.Desired.Load());
    }

    [Fact]
    public async Task A_damaged_state_file_is_a_problem_until_a_stop_removes_it()
    {
        await _harness.StartAsync(StackHarness.Request("api"));

        var file = Path.Combine(_harness.Shop.Project.StackDir, DesiredStateStore.FileName);

        File.WriteAllText(file, "{ \"requested\": [");

        var status = await _harness.Stacks.GetStatusAsync(null, CancellationToken.None);
        var start = await _harness.Stacks.StartAsync(StackHarness.Request("api"), CancellationToken.None);
        var log = await _harness.Stacks.ReadLogAsync(null, "api", false, 5, CancellationToken.None);

        using var restarted = _harness.Restarted();

        var stopped = await _harness.Stacks.StopAsync(null, null, CancellationToken.None);
        var after = await _harness.Stacks.GetStatusAsync(null, CancellationToken.None);

        Assert.All([status.StatusCode, start.StatusCode, log.StatusCode], code => Assert.Equal(StatusCodes.Status500InternalServerError, code));
        Assert.Contains("is damaged: stop the stack", status.Error);
        Assert.True(stopped.IsSuccess);
        Assert.Equal(0, _harness.Cli.RunningAppHosts);
        Assert.False(File.Exists(file));
        Assert.True(after.IsSuccess, after.Error);
    }

    [Fact]
    public async Task The_state_file_is_replaced_whole()
    {
        await _harness.StartAsync(StackHarness.Request("api"));

        Assert.Equal(
            [DesiredStateStore.FileName],
            Directory.GetFiles(_harness.Shop.Project.StackDir, $"{DesiredStateStore.FileName}*").Select(Path.GetFileName));
    }

    [Fact]
    public async Task Secret_values_are_cut_out_of_the_log_lines_in_the_output()
    {
        _harness.Cli.Failing.Add("api");
        _harness.Cli.Logged["api"] = $"connecting with Password={StackHarness.Secret};";

        var status = await _harness.StartAsync(StackHarness.Request("api"));

        Assert.Contains("  connecting with Password=<secret>;", status.Output);
        Assert.DoesNotContain(status.Output, line => line.Contains(StackHarness.Secret));
    }

    [Fact]
    public async Task A_busy_port_refuses_the_start_before_the_AppHost()
    {
        _harness.Ports.Listening.Add(6101);

        var status = await _harness.StartAsync(StackHarness.Request("api"));

        Assert.Equal(StackPhase.Failed, status.Phase);
        Assert.Contains(status.Output, line => line.StartsWith("Port already in use for: api (port 6101)"));
        Assert.Empty(_harness.Cli.Commands);
    }

    [Theory]
    [InlineData("nope", null, null, "Unknown service(s): nope")]
    [InlineData("settings", null, null, "Unknown service(s): settings")]
    [InlineData("api", "-x", null, "Invalid branch name")]
    [InlineData("api", null, "qa", "Unknown environment qa")]
    public async Task A_bad_request_is_refused(string service, string? branch, string? environment, string error)
    {
        var result = await _harness.Stacks.StartAsync(new StartStackRequest([service], branch, null, "o", environment), CancellationToken.None);

        Assert.Equal(StatusCodes.Status400BadRequest, result.StatusCode);
        Assert.Contains(error, result.Error);
        Assert.Empty(_harness.Cli.Calls);
    }

    [Fact]
    public async Task Config_for_a_service_that_takes_none_is_refused()
    {
        var config = new Dictionary<string, JsonElement> { ["api"] = JsonDocument.Parse("{}").RootElement };

        var result = await _harness.Stacks.StartAsync(new StartStackRequest(["api"], null, null, "o", Config: config), CancellationToken.None);

        Assert.Equal(StatusCodes.Status400BadRequest, result.StatusCode);
    }

    [Fact]
    public async Task A_start_naming_a_source_that_was_not_imported_is_refused()
    {
        var request = new StartStackRequest(["api"], null, null, "o", Sources: [new StackSource("shop", new string('a', 40))]);

        var result = await _harness.Stacks.StartAsync(request, CancellationToken.None);

        Assert.Equal(StatusCodes.Status400BadRequest, result.StatusCode);
        Assert.Contains("not imported", result.Error);
        Assert.False(_harness.Shop.Tracker.HasOperation());
    }

    [Theory]
    [InlineData("nope", StatusCodes.Status404NotFound)]
    [InlineData("../shop", StatusCodes.Status400BadRequest)]
    public async Task An_unknown_or_malformed_project_is_refused(string project, int expected)
    {
        var result = await _harness.Stacks.StartAsync(StackHarness.Request("api") with { Project = project }, CancellationToken.None);

        Assert.Equal(expected, result.StatusCode);
    }

    [Fact]
    public async Task Naming_the_default_project_is_the_same_stack_as_naming_none()
    {
        await _harness.StartAsync(StackHarness.Request("api") with { Project = "SHOP" });

        Assert.True((await _harness.StatusAsync()).Running);
        Assert.Same(_harness.Stack("shop"), _harness.Get<StackRegistry>().Find(null).Value);
    }

    [Fact]
    public async Task Two_projects_run_side_by_side_each_with_its_own_AppHost_and_stack()
    {
        var shop = await _harness.StartAsync(StackHarness.Request("api"));
        var other = await _harness.StartAsync(new StartStackRequest(["site"], null, null, "other-owner", Project: "other"));

        Assert.Equal(2, _harness.Cli.RunningAppHosts);
        Assert.Equal(
            [new StackSummary("other", StackPhase.Ready, "other-owner", other.ExpiresAt), new StackSummary("shop", StackPhase.Ready, StackHarness.Owner, shop.ExpiresAt)],
            _harness.Stacks.GetSummaries());
        Assert.Equal(Path.Combine(_harness.Shop.Project.StackDir, "projects", "other"), _harness.Stack("other").Project.StackDir);
        Assert.Equal(["site"], _harness.Stacks.GetServices("other").Value!.Select(service => service.Name));

        await _harness.Stacks.StopAsync("other", "other-owner", CancellationToken.None);

        Assert.Equal(1, _harness.Cli.RunningAppHosts);
        Assert.True((await _harness.StatusAsync()).Running);
        Assert.Equal(["shop"], _harness.Stacks.GetSummaries().Select(summary => summary.Project));
    }

    public void Dispose() => _harness.Dispose();
}
