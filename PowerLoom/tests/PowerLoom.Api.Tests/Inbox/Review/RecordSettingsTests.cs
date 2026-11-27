using System.Net;
using Alba;
using Microsoft.EntityFrameworkCore;
using PowerLoom.MailIntegration.Features.Inbox.Review.Models;
using PowerLoom.MailIntegration.Settings;

namespace PowerLoom.Api.Tests.Inbox.Review;

[Collection(PowerLoomCollection.Name)]
public sealed class RecordSettingsTests(PowerLoomHost host) : IAsyncLifetime
{
    private const string Path = "/api/problem-reports/record-settings";

    private readonly ReceiverTestSetup _setup = new(host);

    public Task InitializeAsync() => _setup.ResetAsync();

    public Task DisposeAsync() => _setup.ResetAsync();

    [Fact]
    public async Task The_project_is_empty_until_it_is_saved_and_then_read_back_trimmed()
    {
        Assert.Equal("", (await host.Host.GetAsJson<ProblemReportRecordsSetting>(Path))!.Project);

        var saved = await host.Host.PutJson(new SaveRecordSettingsRequest("  powerloom  "), Path).Receive<ProblemReportRecordsSetting>();

        Assert.Equal("powerloom", saved!.Project);
        Assert.Equal("powerloom", (await host.Host.GetAsJson<ProblemReportRecordsSetting>(Path))!.Project);
    }

    [Fact]
    public async Task The_project_can_be_cleared()
    {
        await _setup.ChooseProjectAsync();
        await host.Host.PutJson(new SaveRecordSettingsRequest(null), Path).Receive<ProblemReportRecordsSetting>();

        Assert.Equal("", (await host.Host.GetAsJson<ProblemReportRecordsSetting>(Path))!.Project);
    }

    [Theory]
    [InlineData("two\nlines")]
    [InlineData("tab\tseparated")]
    public async Task A_project_that_is_not_one_line_is_refused_and_nothing_is_saved(string project)
    {
        await host.Host.Scenario(scenario =>
        {
            scenario.Put.Json(new SaveRecordSettingsRequest(project)).ToUrl(Path);
            scenario.StatusCodeShouldBe(HttpStatusCode.BadRequest);
        });

        Assert.Empty(await _setup.WithDbAsync(db => db.Configs.Where(row => row.Key == ProblemReportRecordsSetting.Key).ToListAsync()));
    }

    [Fact]
    public async Task A_project_longer_than_a_name_is_refused()
    {
        await host.Host.Scenario(scenario =>
        {
            scenario.Put.Json(new SaveRecordSettingsRequest(new string('p', 101))).ToUrl(Path);
            scenario.StatusCodeShouldBe(HttpStatusCode.BadRequest);
        });
    }
}
