using System.Net;
using Alba;
using Microsoft.Extensions.DependencyInjection;
using PowerLoom.Features.Updates;
using PowerLoom.Features.Updates.Models;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Settings;

namespace PowerLoom.Api.Tests.Updates;

// The apps and options a release offers that the install was never asked about (user decision 2026-12-01): the updater reports
// them with its check, the popup lists them beside Update, the request carries the names ticked and the next check hands
// them back to the updater.
[Collection(PowerLoomCollection.Name)]
public sealed class UpdateNewChoicesTests(PowerLoomHost host) : IAsyncLifetime
{
    private const string StatusPath = "/api/update";
    private const string RequestPath = "/api/update/request";
    private const string CheckPath = "/api/update/check";
    private const string ProgressPath = "/api/update/progress";
    private const string Current = "1111111";
    private const string Latest = "2222222";

    private static readonly InstallChoice DevHub = new("devhub", "DevHub: agents run local app stacks, on this PC", "host");
    private static readonly InstallChoice Searxng = new("searxng", "SearXNG: web search for agents", "option", Installed: true);

    public Task InitializeAsync() => ResetAsync();

    public Task DisposeAsync() => ResetAsync();

    [Fact]
    public async Task A_check_stores_the_new_choices_and_the_status_carries_them()
    {
        await ReportCheckAsync(2, [DevHub, Searxng]);

        var status = await host.Host.GetAsJson<UpdateStatus>(StatusPath);

        Assert.Equal([DevHub, Searxng], status!.NewChoices);
    }

    [Fact]
    public async Task A_choice_the_install_already_has_keeps_its_installed_flag_and_one_without_it_is_not_installed()
    {
        await ReportCheckAsync(2, [DevHub, Searxng]);

        var status = await host.Host.GetAsJson<UpdateStatus>(StatusPath);

        Assert.False(status!.NewChoices[0].Installed);
        Assert.True(status.NewChoices[1].Installed);
    }

    [Fact]
    public async Task A_check_from_an_older_updater_has_no_new_choices()
    {
        var older = new { branch = "release", currentCommit = Current, latestCommit = Latest, commitsBehind = 2 };

        await SendAsUpdaterAsync(older, CheckPath);
        var status = await host.Host.GetAsJson<UpdateStatus>(StatusPath);

        Assert.True(status!.Available);
        Assert.Empty(status.NewChoices);
    }

    [Fact]
    public async Task The_next_check_replaces_the_choices_and_a_release_with_none_clears_them()
    {
        await ReportCheckAsync(2, [DevHub, Searxng]);
        await ReportCheckAsync(2, [Searxng]);

        Assert.Equal([Searxng], (await host.Host.GetAsJson<UpdateStatus>(StatusPath))!.NewChoices);

        await ReportCheckAsync(2, []);

        Assert.Empty((await host.Host.GetAsJson<UpdateStatus>(StatusPath))!.NewChoices);
    }

    [Fact]
    public async Task Choices_are_not_kept_while_there_is_nothing_to_update_to()
    {
        await ReportCheckAsync(0, [DevHub]);

        var status = await host.Host.GetAsJson<UpdateStatus>(StatusPath);

        Assert.Empty(status!.NewChoices);
    }

    [Fact]
    public async Task A_check_keeps_only_choices_install_ps1_could_apply()
    {
        var tooLong = new InstallChoice("longtitle", new string('x', 201), "option");
        var many = Enumerable.Range(1, 25).Select(number => new InstallChoice($"tool{number}", $"Tool {number}", "option")).ToList();
        var bad = new[] { new InstallChoice("Not A Name", "Title", "option"), new InstallChoice("nokind", "Title", "service"), new InstallChoice("notitle", " ", "app"), tooLong };

        await ReportCheckAsync(2, [.. bad, DevHub, DevHub]);
        var first = await host.Host.GetAsJson<UpdateStatus>(StatusPath);

        await ReportCheckAsync(2, many);
        var second = await host.Host.GetAsJson<UpdateStatus>(StatusPath);

        Assert.Equal([DevHub], first!.NewChoices);
        Assert.Equal(20, second!.NewChoices.Count);
    }

    [Fact]
    public async Task Update_with_the_names_ticked_stores_them_and_the_next_check_hands_them_to_the_updater()
    {
        await ReportCheckAsync(2, [DevHub, Searxng]);

        var requested = await host.Host.PostJson(new { install = new[] { "searxng" } }, RequestPath).Receive<UpdateStatus>();
        var instruction = await ReportCheckAsync(2, [DevHub, Searxng]);

        Assert.Equal(UpdatePhase.Requested, requested!.Phase);
        Assert.True(instruction!.Update);
        Assert.Equal(["searxng"], instruction.Install);
    }

    [Fact]
    public async Task Update_with_nothing_ticked_hands_the_updater_an_empty_list()
    {
        await ReportCheckAsync(2, [DevHub]);

        await host.Host.PostJson(new { install = Array.Empty<string>() }, RequestPath).Receive<UpdateStatus>();
        var instruction = await ReportCheckAsync(2, [DevHub]);

        Assert.True(instruction!.Update);
        Assert.Empty(instruction.Install!);
    }

    [Fact]
    public async Task Update_with_an_empty_body_installs_only_the_update_as_the_popup_did_before_choices()
    {
        await ReportCheckAsync(2, [DevHub]);

        var requested = await host.Host.PostJson(new { }, RequestPath).Receive<UpdateStatus>();
        var instruction = await ReportCheckAsync(2, [DevHub]);

        Assert.Equal(UpdatePhase.Requested, requested!.Phase);
        Assert.True(instruction!.Update);
        Assert.Empty(instruction.Install!);
    }

    [Fact]
    public async Task The_names_are_trimmed_lowercased_and_listed_once()
    {
        await ReportCheckAsync(2, [DevHub, Searxng]);

        await host.Host.PostJson(new { install = new[] { " SearXNG ", "searxng", "", "devhub" } }, RequestPath).Receive<UpdateStatus>();
        var instruction = await ReportCheckAsync(2, [DevHub, Searxng]);

        Assert.Equal(["searxng", "devhub"], instruction!.Install);
    }

    [Fact]
    public async Task A_name_that_was_not_offered_is_refused_and_nothing_is_requested()
    {
        await ReportCheckAsync(2, [DevHub]);

        var refused = await host.Host.Scenario(scenario =>
        {
            scenario.Post.Json(new { install = new[] { "devhub", "sandbox" } }).ToUrl(RequestPath);
            scenario.StatusCodeShouldBe(HttpStatusCode.BadRequest);
        });
        var status = await host.Host.GetAsJson<UpdateStatus>(StatusPath);

        Assert.Contains("sandbox isn't a new choice of this release", await refused.ReadAsTextAsync());
        Assert.Equal(UpdatePhase.Idle, status!.Phase);
    }

    [Fact]
    public async Task A_later_request_replaces_the_names_of_an_earlier_one_that_failed()
    {
        await ReportCheckAsync(2, [DevHub, Searxng]);
        await host.Host.PostJson(new { install = new[] { "devhub" } }, RequestPath).Receive<UpdateStatus>();
        await ReportProgressAsync(UpdatePhase.Failed, "build failed");

        await host.Host.PostJson(new { install = new[] { "searxng" } }, RequestPath).Receive<UpdateStatus>();
        var instruction = await ReportCheckAsync(2, [DevHub, Searxng]);

        Assert.Equal(["searxng"], instruction!.Install);
    }

    [Fact]
    public async Task A_check_that_asks_for_no_update_hands_back_no_names()
    {
        await ReportCheckAsync(2, [DevHub]);
        await host.Host.PostJson(new { install = new[] { "devhub" } }, RequestPath).Receive<UpdateStatus>();
        await ReportProgressAsync(UpdatePhase.Updating, null);
        await ReportProgressAsync(UpdatePhase.Idle, "Updated to 2222222.");

        var instruction = await ReportCheckAsync(0, []);

        Assert.False(instruction!.Update);
        Assert.Empty(instruction.Install!);
    }

    [Fact]
    public async Task A_finished_update_leaves_neither_the_choices_nor_the_names()
    {
        await ReportCheckAsync(2, [DevHub, Searxng]);
        await host.Host.PostJson(new { install = new[] { "devhub" } }, RequestPath).Receive<UpdateStatus>();
        await ReportProgressAsync(UpdatePhase.Updating, null);

        var finished = await ReportProgressAsync(UpdatePhase.Idle, "Updated to 2222222.");

        Assert.Empty(finished!.NewChoices);
        Assert.Empty(await StoredInstallAsync());
    }

    [Fact]
    public async Task A_failed_update_keeps_the_choices_so_the_popup_offers_them_again()
    {
        await ReportCheckAsync(2, [DevHub]);
        await ReportProgressAsync(UpdatePhase.Updating, null);

        var failed = await ReportProgressAsync(UpdatePhase.Failed, "build failed");

        Assert.Equal([DevHub], failed!.NewChoices);
    }

    private async Task<UpdateInstruction?> ReportCheckAsync(int behind, IReadOnlyList<InstallChoice> choices)
    {
        var report = new UpdateCheckReport("release", Current, behind == 0 ? Current : Latest, behind, null, null, null, choices);
        var result = await SendAsUpdaterAsync(report, CheckPath);

        return result.ReadAsJson<UpdateInstruction>();
    }

    private async Task<UpdateStatus?> ReportProgressAsync(UpdatePhase phase, string? message)
    {
        var result = await SendAsUpdaterAsync(new UpdateProgressReport(phase, message), ProgressPath);

        return result.ReadAsJson<UpdateStatus>();
    }

    private Task<IScenarioResult> SendAsUpdaterAsync(object body, string path)
    {
        return host.Host.Scenario(scenario =>
        {
            scenario.Put.Json(body).ToUrl(path);
            scenario.WithRequestHeader(UpdaterToken.Header, PowerLoomHost.UpdaterToken);
            scenario.StatusCodeShouldBeOk();
        });
    }

    private async Task<List<string>> StoredInstallAsync()
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        return (await GlobalSettings.ReadAsync<UpdateRecord>(db, UpdateCoordinator.Key, CancellationToken.None))!.Install;
    }

    private async Task ResetAsync()
    {
        using var scope = host.Host.Services.CreateScope();

        await GlobalSettings.DeleteAsync(scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>(), UpdateCoordinator.Key, CancellationToken.None);
    }
}
