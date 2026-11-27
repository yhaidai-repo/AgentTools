using System.Net;
using System.Text.Json;
using Alba;
using Microsoft.Extensions.DependencyInjection;
using PowerLoom.Features.Vaults.WorkHours;
using PowerLoom.Features.Vaults.WorkHours.Models;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Settings;

namespace PowerLoom.Api.Tests.Vaults;

[Collection(PowerLoomCollection.Name)]
public sealed class WorkHoursTests(PowerLoomHost host) : IAsyncLifetime
{
    private const string Path = $"/api/vaults/{PowerLoomHost.Vault}/work-hours";

    public Task InitializeAsync() => ForgetSavedAsync();

    public Task DisposeAsync() => ForgetSavedAsync();

    [Fact]
    public async Task A_vault_that_saved_nothing_works_monday_to_friday_nine_to_five_utc()
    {
        var read = await host.Host.GetAsJson<WorkHoursSettings>(Path);

        AssertHours(read!, "UTC", [1, 2, 3, 4, 5], "09:00", "17:00");
    }

    [Fact]
    public async Task Saved_hours_are_read_back_with_the_days_in_order_and_once_each()
    {
        var settings = new WorkHoursSettings { TimeZone = "Europe/Kyiv", Days = [7, 2, 2, 1], Start = "08:30", End = "16:45" };

        var saved = await host.Host.PutJson(settings, Path).Receive<WorkHoursSettings>();
        var read = await host.Host.GetAsJson<WorkHoursSettings>(Path);

        AssertHours(saved!, "Europe/Kyiv", [1, 2, 7], "08:30", "16:45");
        AssertHours(read!, "Europe/Kyiv", [1, 2, 7], "08:30", "16:45");
    }

    [Fact]
    public async Task UTC_is_saved_as_a_time_zone()
    {
        var saved = await host.Host.PutJson(new WorkHoursSettings { TimeZone = "UTC" }, Path).Receive<WorkHoursSettings>();

        Assert.Equal("UTC", saved!.TimeZone);
    }

    [Theory]
    [InlineData("Mars/Olympus_Mons")]
    [InlineData("FLE Standard Time")]
    [InlineData("UTC+03")]
    [InlineData("")]
    public async Task A_time_zone_that_is_not_an_iana_id_is_refused(string timeZone)
    {
        var detail = await RefusalOfAsync(new WorkHoursSettings { TimeZone = timeZone });

        Assert.StartsWith("Not a time zone", detail);
        AssertHours((await host.Host.GetAsJson<WorkHoursSettings>(Path))!, "UTC", [1, 2, 3, 4, 5], "09:00", "17:00");
    }

    [Theory]
    [InlineData("17:00", "09:00", "The day must start before it ends.")]
    [InlineData("09:00", "09:00", "The day must start before it ends.")]
    [InlineData("9:00", "17:00", "The day's start and end are times")]
    [InlineData("09:00", "24:00", "The day's start and end are times")]
    public async Task A_day_that_does_not_run_from_a_time_to_a_later_one_is_refused(string start, string end, string expected)
    {
        var detail = await RefusalOfAsync(new WorkHoursSettings { Start = start, End = end });

        Assert.StartsWith(expected, detail);
    }

    [Theory]
    [InlineData(new int[0])]
    [InlineData(new[] { 0, 1 })]
    [InlineData(new[] { 8 })]
    public async Task No_working_day_or_a_day_outside_the_week_is_refused(int[] days)
    {
        var detail = await RefusalOfAsync(new WorkHoursSettings { Days = [.. days] });

        Assert.StartsWith("Give at least one working day", detail);
    }

    [Fact]
    public async Task A_vault_PowerLoom_does_not_know_is_not_found()
    {
        await host.Host.Scenario(scenario =>
        {
            scenario.Put.Json(new WorkHoursSettings()).ToUrl("/api/vaults/no-such-vault/work-hours");
            scenario.StatusCodeShouldBe(HttpStatusCode.NotFound);
        });
    }

    private static void AssertHours(WorkHoursSettings settings, string timeZone, int[] days, string start, string end)
    {
        Assert.Equal((timeZone, start, end), (settings.TimeZone, settings.Start, settings.End));
        Assert.Equal(days, settings.Days);
    }

    private async Task<string> RefusalOfAsync(WorkHoursSettings settings)
    {
        var result = await host.Host.Scenario(scenario =>
        {
            scenario.Put.Json(settings).ToUrl(Path);
            scenario.StatusCodeShouldBe(HttpStatusCode.BadRequest);
        });

        using var problem = JsonDocument.Parse(await result.ReadAsTextAsync());

        return problem.RootElement.GetProperty("detail").GetString()!;
    }

    private async Task ForgetSavedAsync()
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        await VaultSettings.DeleteAsync(db, PowerLoomHost.Vault, WorkHoursSettingsStore.SettingsKey, CancellationToken.None);
    }
}
