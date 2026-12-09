using System.Net;
using Alba;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using PowerLoom.Features.Updates;
using PowerLoom.Features.Updates.Models;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;
using PowerLoom.Persistence.Enums;
using PowerLoom.Persistence.Settings;

namespace PowerLoom.Api.Tests.Updates;

[Collection(PowerLoomCollection.Name)]
public sealed class UpdateTests(PowerLoomHost host) : IAsyncLifetime
{
    private const string StatusPath = "/api/update";
    private const string RequestPath = "/api/update/request";
    private const string CheckPath = "/api/update/check";
    private const string ProgressPath = "/api/update/progress";
    private const string Current = "1111111";
    private const string Latest = "2222222";
    private const string TestStage = "update-test";
    private const string TestRunMarker = "update-test-run";

    private static readonly ReleaseNoteSection[] Notes =
    [
        new("2026-12-01 - Faster backlog", ["The backlog opens faster.", "Vault reviews keep their place."]),
        new("2026-11-20", ["Update notes show what is new."]),
    ];

    public Task InitializeAsync() => ResetAsync();

    public Task DisposeAsync() => ResetAsync();

    [Fact]
    public async Task Nothing_is_available_before_the_host_s_updater_has_reported()
    {
        var status = await host.Host.GetAsJson<UpdateStatus>(StatusPath);

        Assert.False(status!.Available);
        Assert.Null(status.CheckedAt);
        Assert.Equal(UpdatePhase.Idle, status.Phase);
    }

    [Fact]
    public async Task A_check_behind_the_release_branch_offers_the_update_but_does_not_start_it()
    {
        var instruction = await ReportCheckAsync(2);
        var status = await host.Host.GetAsJson<UpdateStatus>(StatusPath);

        Assert.False(instruction!.Update);
        Assert.True(status!.Available);
        Assert.Equal("release", status.Branch);
        Assert.Equal(Current, status.CurrentCommit);
        Assert.Equal(Latest, status.LatestCommit);
        Assert.Equal(2, status.CommitsBehind);
        Assert.Equivalent(Notes, status.ReleaseNotes);
        Assert.NotNull(status.CheckedAt);
    }

    [Fact]
    public async Task A_check_carries_the_version_of_the_offered_release_and_none_for_a_release_without_one()
    {
        await SendAsUpdaterAsync(new UpdateCheckReport("release", Current, Latest, 2, null, null, Notes, null, "2026.12.3"), CheckPath, HttpStatusCode.OK);
        var versioned = await host.Host.GetAsJson<UpdateStatus>(StatusPath);

        await SendAsUpdaterAsync(new UpdateCheckReport("release", Current, Latest, 2, null, null, Notes), CheckPath, HttpStatusCode.OK);
        var unversioned = await host.Host.GetAsJson<UpdateStatus>(StatusPath);

        Assert.Equal("2026.12.3", versioned!.LatestVersion);
        Assert.Null(unversioned!.LatestVersion);
    }

    [Fact]
    public async Task A_check_from_an_older_updater_with_commit_subjects_offers_the_update_without_notes()
    {
        var oldReport = new
        {
            branch = "release",
            currentCommit = Current,
            latestCommit = Latest,
            commitsBehind = 2,
            changes = new[] { new { commit = Latest, subject = "Faster backlog" } },
        };

        await SendAsUpdaterAsync(oldReport, CheckPath, HttpStatusCode.OK);
        var json = await host.Host.Scenario(scenario => scenario.Get.Url(StatusPath));
        var status = json.ReadAsJson<UpdateStatus>();

        Assert.True(status!.Available);
        Assert.Empty(status.ReleaseNotes);
        Assert.DoesNotContain("Faster backlog", await json.ReadAsTextAsync());
    }

    [Fact]
    public async Task A_check_from_the_new_updater_has_release_notes_and_no_changes_key()
    {
        var report = new
        {
            branch = "release",
            currentCommit = Current,
            latestCommit = Latest,
            commitsBehind = 2,
            releaseNotes = new[] { new { heading = "2026-12-01", items = new[] { "The backlog opens faster." } } },
        };

        await SendAsUpdaterAsync(report, CheckPath, HttpStatusCode.OK);
        var status = await host.Host.GetAsJson<UpdateStatus>(StatusPath);

        Assert.True(status!.Available);
        Assert.Equal("The backlog opens faster.", Assert.Single(Assert.Single(status.ReleaseNotes).Items));
    }

    [Fact]
    public async Task A_check_with_a_section_that_has_no_points_leaves_that_section_out()
    {
        var report = """
            {"branch":"release","currentCommit":"1111111","latestCommit":"2222222","commitsBehind":2,
             "releaseNotes":[{"heading":"2026-12-02"},{"heading":"2026-12-01","items":null},{"heading":"2026-11-30","items":["A point."]}]}
            """;

        await SendRawAsUpdaterAsync(report, CheckPath);
        var status = await host.Host.GetAsJson<UpdateStatus>(StatusPath);

        Assert.Equal(["2026-11-30"], status!.ReleaseNotes.Select(section => section.Heading));
    }

    [Fact]
    public async Task A_check_keeps_at_most_twenty_points_and_three_sections()
    {
        var sections = Enumerable.Range(1, 5).Select(number => new ReleaseNoteSection($"2026-11-0{number}", Enumerable.Range(1, 12).Select(item => $"Point {number}.{item}").ToList())).ToList();

        await SendAsUpdaterAsync(new UpdateCheckReport("release", Current, Latest, 2, null, null, sections), CheckPath, HttpStatusCode.OK);
        var status = await host.Host.GetAsJson<UpdateStatus>(StatusPath);

        Assert.Equal(["2026-11-01", "2026-11-02"], status!.ReleaseNotes.Select(section => section.Heading));
        Assert.Equal([12, 8], status.ReleaseNotes.Select(section => section.Items.Count));
    }

    [Fact]
    public async Task A_requested_update_is_started_by_the_next_check_and_its_progress_is_shown()
    {
        await ReportCheckAsync(2);

        var requested = await host.Host.PostJson(new { }, RequestPath).Receive<UpdateStatus>();
        var instruction = await ReportCheckAsync(2);
        var updating = await ReportProgressAsync(UpdatePhase.Updating, "Pulling 2 changes");

        Assert.Equal(UpdatePhase.Requested, requested!.Phase);
        Assert.True(instruction!.Update);
        Assert.Equal(UpdatePhase.Updating, updating!.Phase);
        Assert.Equal("Pulling 2 changes", updating.Message);
    }

    [Fact]
    public async Task An_update_is_refused_while_PowerLoom_is_up_to_date_or_another_update_is_in_progress()
    {
        await ReportCheckAsync(0);
        var upToDate = await RequestRefusedAsync();

        await ReportCheckAsync(2);
        await host.Host.PostJson(new { }, RequestPath).Receive<UpdateStatus>();
        var twice = await RequestRefusedAsync();

        Assert.Contains("up to date", upToDate);
        Assert.Contains("already in progress", twice);
    }

    [Fact]
    public async Task A_failed_update_can_be_requested_again()
    {
        await ReportCheckAsync(2);
        await host.Host.PostJson(new { }, RequestPath).Receive<UpdateStatus>();
        await ReportProgressAsync(UpdatePhase.Failed, "docker compose build agent-runner failed.");

        var again = await host.Host.PostJson(new { }, RequestPath).Receive<UpdateStatus>();

        Assert.Equal(UpdatePhase.Requested, again!.Phase);
        Assert.Null(again.Message);
    }

    [Fact]
    public async Task A_check_that_still_finds_an_update_running_reports_it_as_cut_off()
    {
        await ReportCheckAsync(2);
        await host.Host.PostJson(new { }, RequestPath).Receive<UpdateStatus>();
        await ReportProgressAsync(UpdatePhase.Updating, null);

        var instruction = await ReportCheckAsync(2);
        var status = await host.Host.GetAsJson<UpdateStatus>(StatusPath);

        Assert.False(instruction!.Update);
        Assert.Equal(UpdatePhase.Failed, status!.Phase);
        Assert.Contains("stopped before it finished", status.Message);
    }

    [Fact]
    public async Task A_finished_update_no_longer_offers_the_release_it_installed()
    {
        await ReportCheckAsync(2);
        await host.Host.PostJson(new { }, RequestPath).Receive<UpdateStatus>();
        await ReportProgressAsync(UpdatePhase.Updating, "Updating to 2222222");

        await ReportProgressAsync(UpdatePhase.Idle, "Updated to 2222222.");
        var status = await host.Host.GetAsJson<UpdateStatus>(StatusPath);

        Assert.False(status!.Available);
        Assert.Equal(Latest, status.CurrentCommit);
        Assert.Equal(Latest, status.LatestCommit);
        Assert.Equal(0, status.CommitsBehind);
        Assert.Empty(status.ReleaseNotes);
        Assert.NotNull(status.CheckedAt);
        Assert.Equal(UpdatePhase.Idle, status.Phase);
    }

    [Fact]
    public async Task An_idle_report_without_an_update_in_progress_leaves_the_check_alone()
    {
        await ReportCheckAsync(2);

        await ReportProgressAsync(UpdatePhase.Idle, null);
        var status = await host.Host.GetAsJson<UpdateStatus>(StatusPath);

        Assert.True(status!.Available);
        Assert.Equal(Current, status.CurrentCommit);
        Assert.Equal(2, status.CommitsBehind);
        Assert.Equivalent(Notes, status.ReleaseNotes);
    }

    [Fact]
    public async Task A_failed_update_keeps_the_offer()
    {
        await ReportCheckAsync(2);
        await ReportProgressAsync(UpdatePhase.Updating, null);

        await ReportProgressAsync(UpdatePhase.Failed, "build failed");
        var status = await host.Host.GetAsJson<UpdateStatus>(StatusPath);

        Assert.True(status!.Available);
        Assert.Equal(Current, status.CurrentCommit);
        Assert.Equal(2, status.CommitsBehind);
    }

    [Fact]
    public async Task After_a_finished_update_a_request_is_refused_until_a_check_finds_something_new()
    {
        await ReportCheckAsync(2);
        await ReportProgressAsync(UpdatePhase.Updating, null);
        await ReportProgressAsync(UpdatePhase.Idle, "Updated to 2222222.");

        var refused = await RequestRefusedAsync();
        await ReportCheckAsync(3);
        var offered = await host.Host.GetAsJson<UpdateStatus>(StatusPath);

        Assert.Contains("up to date", refused);
        Assert.True(offered!.Available);
        Assert.Equal(3, offered.CommitsBehind);
        Assert.Equivalent(Notes, offered.ReleaseNotes);
    }

    [Fact]
    public async Task A_check_on_the_offered_release_settles_an_update_whose_idle_report_was_lost()
    {
        await ReportCheckAsync(2);
        await ReportProgressAsync(UpdatePhase.Updating, null);

        await SendAsUpdaterAsync(new UpdateCheckReport("release", Latest, Latest, 0, null, null, Notes), CheckPath, HttpStatusCode.OK);
        var status = await host.Host.GetAsJson<UpdateStatus>(StatusPath);

        Assert.Equal(UpdatePhase.Idle, status!.Phase);
        Assert.Equal($"Updated to {Latest}.", status.Message);
        Assert.False(status.Available);
        Assert.Empty(status.ReleaseNotes);
    }

    [Fact]
    public async Task A_request_overtaken_by_a_deploy_by_hand_is_settled()
    {
        await ReportCheckAsync(2);
        await host.Host.PostJson(new { }, RequestPath).Receive<UpdateStatus>();

        var instruction = await ReportCheckAsync(0);
        var status = await host.Host.GetAsJson<UpdateStatus>(StatusPath);

        Assert.False(instruction!.Update);
        Assert.Equal(UpdatePhase.Idle, status!.Phase);
    }

    [Fact]
    public async Task A_failure_overtaken_by_a_deploy_by_hand_is_settled()
    {
        await ReportCheckAsync(2);
        await host.Host.PostJson(new { }, RequestPath).Receive<UpdateStatus>();
        await ReportProgressAsync(UpdatePhase.Failed, "build failed");

        await ReportCheckAsync(0);
        var status = await host.Host.GetAsJson<UpdateStatus>(StatusPath);

        Assert.Equal(UpdatePhase.Idle, status!.Phase);
        Assert.Null(status.Message);
    }

    [Fact]
    public async Task A_failing_check_keeps_the_offered_update_and_says_since_when_checks_fail()
    {
        await ReportCheckAsync(2);

        var first = await ReportCheckProblemAsync("git fetch origin release failed.");
        var since = (await host.Host.GetAsJson<UpdateStatus>(StatusPath))!.CheckProblemSince;
        await ReportCheckProblemAsync("git fetch origin release failed again.");
        var failing = await host.Host.GetAsJson<UpdateStatus>(StatusPath);
        await ReportCheckAsync(2);
        var recovered = await host.Host.GetAsJson<UpdateStatus>(StatusPath);

        Assert.False(first!.Update);
        Assert.True(failing!.Available);
        Assert.Equal(Latest, failing.LatestCommit);
        Assert.Equal("git fetch origin release failed again.", failing.CheckProblem);
        Assert.Equal(since, failing.CheckProblemSince);
        Assert.Null(recovered!.CheckProblem);
        Assert.Null(recovered.CheckProblemSince);
    }

    [Fact]
    public async Task Full_SHA_256_commit_ids_are_accepted()
    {
        var current = new string('a', 64);
        var latest = new string('b', 64);

        await SendAsUpdaterAsync(new UpdateCheckReport("release", current, latest, 1, []), CheckPath, HttpStatusCode.OK);
        var status = await host.Host.GetAsJson<UpdateStatus>(StatusPath);

        Assert.Equal(latest, status!.LatestCommit);
    }

    [Theory]
    [InlineData(null, Current, Latest, 0)]
    [InlineData("release", "not-a-commit", Latest, 0)]
    [InlineData("release", Current, null, 0)]
    [InlineData("release", Current, Latest, -1)]
    public async Task A_broken_check_is_refused(string? branch, string? current, string? latest, int behind)
    {
        await SendAsUpdaterAsync(new UpdateCheckReport(branch, current, latest, behind, []), CheckPath, HttpStatusCode.BadRequest);
    }

    [Theory]
    [InlineData(null)]
    [InlineData("wrong-token")]
    public async Task Only_the_host_updater_reports_checks_and_progress(string? token)
    {
        var check = await SendAsync(new UpdateCheckReport("release", Current, Latest, 2, null, null, Notes), CheckPath, token, HttpStatusCode.Unauthorized);
        var progress = await SendAsync(new UpdateProgressReport(UpdatePhase.Failed, "fake"), ProgressPath, token, HttpStatusCode.Unauthorized);
        var status = await host.Host.GetAsJson<UpdateStatus>(StatusPath);

        Assert.Contains("updater token", check);
        Assert.Contains("updater token", progress);
        Assert.Null(status!.CheckedAt);
        Assert.Equal(UpdatePhase.Idle, status.Phase);
    }

    [Fact]
    public async Task The_updater_s_reports_also_need_PowerLoom_s_service_token()
    {
        var refused = await host.Host.Scenario(scenario =>
        {
            scenario.Put.Json(new UpdateCheckReport("release", Current, Latest, 2, null, null, Notes)).ToUrl(CheckPath);
            scenario.WithRequestHeader(PowerLoomHost.AnonymousMarker, "true");
            scenario.WithRequestHeader(UpdaterToken.Header, PowerLoomHost.UpdaterToken);
            scenario.StatusCodeShouldBe(HttpStatusCode.Unauthorized);
        });
        var status = await host.Host.GetAsJson<UpdateStatus>(StatusPath);

        Assert.Contains("Service token required", await refused.ReadAsTextAsync());
        Assert.Null(status!.CheckedAt);
    }

    [Fact]
    public async Task Only_the_web_requests_an_update()
    {
        await SendAsUpdaterAsync(new UpdateProgressReport(UpdatePhase.Requested, null), ProgressPath, HttpStatusCode.BadRequest);
    }

    [Fact]
    public async Task The_status_counts_the_agent_runs_an_update_waits_for_but_not_chat_sessions()
    {
        var before = await host.Host.GetAsJson<UpdateStatus>(StatusPath);

        await AddRunAsync(TestStage, RunOutcome.Running);
        await AddRunAsync("chat", RunOutcome.Running);
        await AddRunAsync(TestStage, RunOutcome.Success);
        var after = await host.Host.GetAsJson<UpdateStatus>(StatusPath);

        Assert.Equal(before!.RunsInProgress + 1, after!.RunsInProgress);
    }

    // Each report and the user's request read the stored update, change it and save it back; they wait for each other (the lock), so
    // one never saves over what the other just wrote.
    [Fact]
    public async Task A_request_waits_while_another_change_of_the_update_is_in_progress()
    {
        await ReportCheckAsync(2);

        await using var held = await HeldAdvisoryLock.TakeAsync(host, UpdateCoordinator.LockKey);

        var requesting = host.Host.PostJson(new { }, RequestPath).Receive<UpdateStatus>();

        Assert.True(await HeldAdvisoryLock.StaysWaitingAsync(requesting));

        await held.ReleaseAsync();

        Assert.Equal(UpdatePhase.Requested, (await requesting)!.Phase);
    }

    [Fact]
    public async Task A_check_report_waits_while_another_change_of_the_update_is_in_progress()
    {
        await using var held = await HeldAdvisoryLock.TakeAsync(host, UpdateCoordinator.LockKey);

        var reporting = ReportCheckAsync(2);

        Assert.True(await HeldAdvisoryLock.StaysWaitingAsync(reporting));

        await held.ReleaseAsync();
        await reporting;

        Assert.True((await host.Host.GetAsJson<UpdateStatus>(StatusPath))!.Available);
    }

    [Fact]
    public async Task A_progress_report_waits_while_another_change_of_the_update_is_in_progress()
    {
        await using var held = await HeldAdvisoryLock.TakeAsync(host, UpdateCoordinator.LockKey);

        var reporting = ReportProgressAsync(UpdatePhase.Failed, "The pull failed.");

        Assert.True(await HeldAdvisoryLock.StaysWaitingAsync(reporting));

        await held.ReleaseAsync();

        Assert.Equal(UpdatePhase.Failed, (await reporting)!.Phase);
    }

    private async Task<UpdateInstruction?> ReportCheckAsync(int behind)
    {
        var report = new UpdateCheckReport("release", Current, behind == 0 ? Current : Latest, behind, null, null, behind == 0 ? [] : Notes);
        var result = await SendAsUpdaterAsync(report, CheckPath, HttpStatusCode.OK);

        return result.ReadAsJson<UpdateInstruction>();
    }

    private async Task<UpdateInstruction?> ReportCheckProblemAsync(string problem)
    {
        var result = await SendAsUpdaterAsync(new UpdateCheckReport("release", null, null, 0, null, problem), CheckPath, HttpStatusCode.OK);

        return result.ReadAsJson<UpdateInstruction>();
    }

    private async Task<UpdateStatus?> ReportProgressAsync(UpdatePhase phase, string? message)
    {
        var result = await SendAsUpdaterAsync(new UpdateProgressReport(phase, message), ProgressPath, HttpStatusCode.OK);

        return result.ReadAsJson<UpdateStatus>();
    }

    private Task<IScenarioResult> SendAsUpdaterAsync(object body, string path, HttpStatusCode expected)
    {
        return host.Host.Scenario(scenario =>
        {
            scenario.Put.Json(body).ToUrl(path);
            scenario.WithRequestHeader(UpdaterToken.Header, PowerLoomHost.UpdaterToken);
            scenario.StatusCodeShouldBe(expected);
        });
    }

    private Task<IScenarioResult> SendRawAsUpdaterAsync(string json, string path)
    {
        return host.Host.Scenario(scenario =>
        {
            scenario.Put.Json(System.Text.Json.JsonDocument.Parse(json).RootElement).ToUrl(path);
            scenario.WithRequestHeader(UpdaterToken.Header, PowerLoomHost.UpdaterToken);
            scenario.StatusCodeShouldBe(HttpStatusCode.OK);
        });
    }

    private async Task<string> SendAsync(object body, string path, string? token, HttpStatusCode expected)
    {
        var result = await host.Host.Scenario(scenario =>
        {
            scenario.Put.Json(body).ToUrl(path);

            if (token is not null)
                scenario.WithRequestHeader(UpdaterToken.Header, token);

            scenario.StatusCodeShouldBe(expected);
        });

        return await result.ReadAsTextAsync();
    }

    private async Task<string> RequestRefusedAsync()
    {
        var refused = await host.Host.Scenario(scenario =>
        {
            scenario.Post.Json(new { }).ToUrl(RequestPath);
            scenario.StatusCodeShouldBe(HttpStatusCode.Conflict);
        });

        return await refused.ReadAsTextAsync();
    }

    private Task AddRunAsync(string stage, RunOutcome outcome) => WithDbAsync(async db =>
    {
        db.AgentRuns.Add(new AgentRun { Stage = stage, Outcome = outcome, Model = TestRunMarker });
        await db.SaveChangesAsync();
    });

    private Task ResetAsync() => WithDbAsync(async db =>
    {
        await GlobalSettings.DeleteAsync(db, UpdateCoordinator.Key, CancellationToken.None);
        await db.AgentRuns.Where(run => run.Model == TestRunMarker).ExecuteDeleteAsync();
    });

    private async Task WithDbAsync(Func<PowerLoomDbContext, Task> action)
    {
        using var scope = host.Host.Services.CreateScope();

        await action(scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>());
    }
}
