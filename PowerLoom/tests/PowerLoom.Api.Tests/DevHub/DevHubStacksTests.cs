using Alba;
using PowerLoom.Api.Tests.Probes;
using PowerLoom.DevHubIntegration.Features.DevHub.Models;
using System.Net;

namespace PowerLoom.Api.Tests.DevHub;

[Collection(PowerLoomCollection.Name)]
public sealed class DevHubStacksTests(PowerLoomHost host)
{
    private const string DevHubPath = $"/api/vaults/{PowerLoomHost.Vault}/devhub";

    [Fact]
    public async Task The_stacks_come_from_DevHub_asked_with_the_saved_token()
    {
        await using var devHub = await FakeDevHub.StartAsync();

        await SaveDevHubAsync(true, devHub.Urls.Single());

        var stacks = await host.Host.GetAsJson<DevHubStack[]>($"{DevHubPath}/stacks");

        Assert.Equal([new DevHubStack("pvs", "ready", null, DateTimeOffset.Parse("2026-12-06T15:40:00Z"))], stacks!);
    }

    [Fact]
    public async Task The_dashboard_link_comes_from_DevHub_and_its_reason_is_passed_on_when_there_is_none()
    {
        await using var devHub = await FakeDevHub.StartAsync();

        await SaveDevHubAsync(true, devHub.Urls.Single());

        var dashboard = await host.Host.PostJson(new OpenDashboardRequest("pvs"), $"{DevHubPath}/dashboard").Receive<DevHubDashboard>();
        var refusal = await PostDashboardAsync("nope", HttpStatusCode.Conflict);

        Assert.Equal(new DevHubDashboard(FakeDevHub.DashboardUrl), dashboard);
        Assert.Contains(FakeDevHub.NoDashboard, refusal);
    }

    [Fact]
    public async Task With_DevHub_off_there_are_no_stacks_and_no_dashboard()
    {
        await SaveDevHubAsync(false, "http://127.0.0.1:1");

        var stacks = await host.Host.GetAsJson<DevHubStack[]>($"{DevHubPath}/stacks");
        var refusal = await PostDashboardAsync("pvs", HttpStatusCode.Conflict);

        Assert.Empty(stacks!);
        Assert.Contains("DevHub is off", refusal);
    }

    [Fact]
    public async Task A_dashboard_without_a_project_is_refused()
    {
        var refusal = await PostDashboardAsync("", HttpStatusCode.BadRequest);

        Assert.Contains("Name the project", refusal);
    }

    private Task SaveDevHubAsync(bool enabled, string url) => host.Host.PutJson(new SaveDevHubRequest(enabled, url, FakeDevHub.Token), DevHubPath).Receive<DevHubSummary>();

    private async Task<string> PostDashboardAsync(string project, HttpStatusCode status)
    {
        var result = await host.Host.Scenario(scenario =>
        {
            scenario.Post.Json(new OpenDashboardRequest(project)).ToUrl($"{DevHubPath}/dashboard");
            scenario.StatusCodeShouldBe(status);
        });

        return await result.ReadAsTextAsync();
    }
}
