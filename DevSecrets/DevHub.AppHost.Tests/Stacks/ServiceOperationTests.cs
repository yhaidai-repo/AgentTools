using DevHub.AppHost.Tests.Support;
using DevSecrets.DevHub.Models;
using DevSecrets.DevHub.Stacks;
using Microsoft.AspNetCore.Http;

namespace DevHub.AppHost.Tests.Stacks;

// start_service, stop_service, restart_service and switch_dependency.
public sealed class ServiceOperationTests : IDisposable
{
    private readonly StackHarness _harness = new();

    private static ServiceCall Call(string service, string? owner = StackHarness.Owner) => new(service, null, owner);

    [Fact]
    public async Task Starting_a_service_adds_it_to_the_running_stack()
    {
        await RunningAsync("api");

        var status = await AcceptedAsync(_harness.Operations.StartAsync(Call("worker"), CancellationToken.None));

        Assert.Equal(["resource worker start [shop]"], _harness.Cli.Commands);
        Assert.Equal(StackPhase.Ready, status.Phase);
        Assert.Equal(0, status.ExitCode);
        Assert.Equal(StackHarness.Owner, status.Owner);
        Assert.NotNull(status.ExpiresAt);
        Assert.Equal(["api", "worker"], status.RequestedServices);
        Assert.Equal(["api", "broker", "worker"], status.Services.Select(service => service.Name));
    }

    [Fact]
    public async Task A_service_that_fails_to_start_leaves_the_others_running()
    {
        await RunningAsync("api");
        _harness.Cli.Failing.Add("worker");

        var status = await AcceptedAsync(_harness.Operations.StartAsync(Call("worker"), CancellationToken.None));

        Assert.Equal(StackPhase.Ready, status.Phase);
        Assert.Equal(1, status.ExitCode);
        Assert.True(status.Services.Single(service => service.Name == "api").Running);
        Assert.Contains(status.Output, line => line.StartsWith("Not ready: worker"));
        Assert.Equal(1, _harness.Cli.RunningAppHosts);
    }

    [Fact]
    public async Task Stopping_a_service_stops_only_it_and_a_restart_leaves_it_out()
    {
        await RunningAsync("api", "worker");

        var status = await AcceptedAsync(_harness.Operations.StopAsync(Call("worker"), CancellationToken.None));

        Assert.Equal(0, status.ExitCode);
        Assert.Contains("Stopped worker", status.Output);
        Assert.Equal(["resource worker stop [shop]"], _harness.Cli.Commands);
        Assert.Equal(["api"], status.RequestedServices);
        Assert.Equal(["api", "broker"], _harness.Shop.Desired.Load()!.Resources.Order());
        Assert.Equal(StackPhase.Ready, status.Phase);
    }

    [Fact]
    public async Task A_stop_of_a_service_that_never_settles_is_answered_at_once_and_reports_later()
    {
        await RunningAsync("api");
        _harness.Cli.Unsettled["api"] = int.MaxValue;

        var accepted = await _harness.Operations.StopAsync(Call("api"), CancellationToken.None);
        var during = await _harness.StatusAsync();

        await _harness.Shop.Work;

        var after = await _harness.StatusAsync();

        Assert.Equal(StatusCodes.Status202Accepted, accepted.StatusCode);
        Assert.Equal(StackPhase.Starting, during.Phase);
        Assert.Contains("Stopping api", after.Output);
        Assert.Equal(1, after.ExitCode);
        Assert.Contains("api", after.RequestedServices);
        Assert.Empty(_harness.Cli.Commands);
    }

    [Fact]
    public async Task Restarting_a_running_service_restarts_only_it()
    {
        await RunningAsync("api");

        var status = await AcceptedAsync(_harness.Operations.RestartAsync(Call("api"), CancellationToken.None));

        Assert.Equal(["resource api restart [shop]"], _harness.Cli.Commands);
        Assert.Equal(0, status.ExitCode);
    }

    [Fact]
    public async Task Restarting_a_stopped_service_starts_it()
    {
        await RunningAsync("api", "worker");
        await AcceptedAsync(_harness.Operations.StopAsync(Call("worker"), CancellationToken.None));
        _harness.Cli.ClearCalls();

        await AcceptedAsync(_harness.Operations.RestartAsync(Call("worker"), CancellationToken.None));

        Assert.Equal(["resource worker start [shop]"], _harness.Cli.Commands);
    }

    [Fact]
    public async Task A_switch_waits_until_the_service_has_settled_and_is_kept()
    {
        await RunningAsync("api");
        _harness.Cli.Unsettled["api"] = 3;

        var status = await AcceptedAsync(_harness.Operations.SwitchAsync(Call("api"), new SwitchRequest("orders", "dev"), CancellationToken.None));
        var calls = _harness.Cli.Calls.ToList();

        Assert.Equal(["resource api switch-orders --value dev [shop]"], _harness.Cli.Commands);
        Assert.True(calls.Take(calls.IndexOf(_harness.Cli.Commands[0])).Count(call => call.StartsWith("describe")) > 3);
        Assert.Equal(0, status.ExitCode);
        Assert.Equal("dev", status.Services.Single(service => service.Name == "api").Targets["orders"]);
        Assert.Equal("dev", _harness.Shop.Desired.Load()!.Switches["api"]["orders"]);
    }

    [Fact]
    public async Task A_switch_of_a_service_that_never_settles_is_not_sent()
    {
        await RunningAsync("api");
        _harness.Cli.Unsettled["api"] = int.MaxValue;

        var status = await AcceptedAsync(_harness.Operations.SwitchAsync(Call("api"), new SwitchRequest("orders", "dev"), CancellationToken.None));

        Assert.Empty(_harness.Cli.Commands);
        Assert.Equal(1, status.ExitCode);
        Assert.Contains(status.Output, line => line.Contains("still Starting"));
    }

    [Fact]
    public async Task A_switch_the_AppHost_refuses_is_reported_and_not_kept()
    {
        await RunningAsync("api");

        var status = await AcceptedAsync(_harness.Operations.SwitchAsync(Call("api"), new SwitchRequest("orders", "nowhere"), CancellationToken.None));

        Assert.Equal(1, status.ExitCode);
        Assert.Contains(status.Output, line => line.Contains("is not one of"));
        Assert.Empty(_harness.Shop.Desired.Load()!.Switches);
    }

    [Theory]
    [InlineData("orders & calc", "dev")]
    [InlineData("orders", "--apphost")]
    [InlineData("orders", "")]
    public async Task A_switch_with_names_that_are_not_plain_names_is_refused(string dependency, string target)
    {
        await RunningAsync("api");

        var result = await _harness.Operations.SwitchAsync(Call("api"), new SwitchRequest(dependency, target), CancellationToken.None);

        Assert.Equal(StatusCodes.Status400BadRequest, result.StatusCode);
        Assert.Empty(_harness.Cli.Commands);
    }

    [Fact]
    public async Task Another_owner_can_not_change_a_service()
    {
        await RunningAsync("api");

        var result = await _harness.Operations.RestartAsync(Call("api", "someone-else"), CancellationToken.None);

        Assert.Equal(StatusCodes.Status409Conflict, result.StatusCode);
        Assert.Empty(_harness.Cli.Commands);
    }

    [Fact]
    public async Task Without_a_running_stack_nothing_is_started()
    {
        var none = await _harness.Operations.StartAsync(Call("api"), CancellationToken.None);

        await RunningAsync("api");
        _harness.Cli.Crash();

        var crashed = await _harness.Operations.StartAsync(Call("api"), CancellationToken.None);

        Assert.Equal(StatusCodes.Status409Conflict, none.StatusCode);
        Assert.Equal(StatusCodes.Status409Conflict, crashed.StatusCode);
    }

    [Fact]
    public async Task An_unknown_service_is_not_found()
    {
        await RunningAsync("api");

        var result = await _harness.Operations.StopAsync(Call("nope"), CancellationToken.None);

        Assert.Equal(StatusCodes.Status404NotFound, result.StatusCode);
    }

    [Fact]
    public async Task A_service_of_a_repo_the_branch_stack_has_not_reached_restarts_the_AppHost_with_it()
    {
        const string branch = "feature/x";

        _harness.Git.Git(_harness.Git.HostRepo, "branch", branch);
        _harness.Tools.Git(_harness.Tools.HostRepo, "branch", branch);
        await _harness.StartAsync(StackHarness.Request("api") with { Branch = branch });
        _harness.Cli.ClearCalls();

        var status = await AcceptedAsync(_harness.Operations.StartAsync(Call("tool"), CancellationToken.None));

        Assert.Equal(0, status.ExitCode);
        Assert.Contains("start [shop]", _harness.Cli.Commands);
        Assert.Equal(["api", "broker", "tool"], status.Services.Select(service => service.Name));
        Assert.Contains("\"tools\"", _harness.Cli.StartEnvironments[^1]["DEVHUB_REPOS"]);
    }

    private async Task RunningAsync(params string[] services)
    {
        await _harness.StartAsync(StackHarness.Request(services));
        _harness.Cli.ClearCalls();
    }

    private async Task<StackStatus> AcceptedAsync(Task<HubResult> operation)
    {
        var result = await operation;

        Assert.True(result.IsSuccess, result.Error);
        Assert.Equal(StatusCodes.Status202Accepted, result.StatusCode);

        return await _harness.SettledAsync();
    }

    public void Dispose() => _harness.Dispose();
}
