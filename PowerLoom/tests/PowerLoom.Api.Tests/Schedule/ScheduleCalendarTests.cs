using System.Text.Json;
using Alba;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Options;
using PowerLoom.Api.Tests.Probes;
using PowerLoom.Domain.Tasks.Models;
using PowerLoom.Features.GoogleCalendar;
using PowerLoom.Features.GoogleCalendar.Models;
using PowerLoom.Features.Schedule.CalendarSync;
using PowerLoom.Features.Schedule.Models;
using PowerLoom.Features.Tasks.CloseItem.Models;
using PowerLoom.GoogleDriveIntegration.Settings;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;
using PowerLoom.Persistence.Enums;
using static PowerLoom.Api.Tests.Schedule.ForecastData;

namespace PowerLoom.Api.Tests.Schedule;

// The schedule and Google Calendar (user decision 2026-11-28): busy times and moved events count when a schedule is
// forecast or saved, a save shows it in the PowerLoom calendar, and a failing Google never loses a save.
[Collection(PowerLoomCollection.Name)]
public sealed class ScheduleCalendarTests(PowerLoomHost host) : IAsyncLifetime
{
    private const string Vault = "calendar-sync-vault";
    private const string Path = $"/api/vaults/{Vault}/schedule";
    private const string Task = "AT-930001";
    private const string Title = "Plan the report";
    private const string Stages = """[{"stage":"implement","agentHours":1,"userHours":1}]""";
    private const string Refused = "Google answered 403: no access";

    private static readonly SaveScheduleRequest Request = new([], new CalibrationRatio(null, null, false), null, "planning", null);
    private static readonly string[] Writes = ["insert", "patch", "delete"];

    private TestClock Clock => host.Host.Services.GetRequiredService<TestClock>();

    private FakeCalendarApi Calendar => host.Host.Services.GetRequiredService<FakeCalendarApi>();

    public async System.Threading.Tasks.Task InitializeAsync()
    {
        ResetCalendar();
        await ForgetAsync();
        await SeedAsync();
        await ConnectAsync(enabled: true);
        Clock.HeldAt = new DateTimeOffset(FridayMorning);
    }

    public async System.Threading.Tasks.Task DisposeAsync()
    {
        Clock.HeldAt = null;
        ResetCalendar();
        await ForgetAsync();
    }

    [Fact]
    public async System.Threading.Tasks.Task Google_busy_times_push_the_users_stages()
    {
        Calendar.Busy.Add(new BusyTime(At(27, 9), At(27, 12)));

        var forecast = await ForecastAsync();

        var user = SlotOf(forecast.Slots, SlotKinds.User);
        Assert.Equal((Utc(27, 12), Utc(27, 13)), (user.StartsAt, user.EndsAt));
        Assert.Equal(GoogleUse.Used, forecast.Google);
        Assert.DoesNotContain(Calendar.Calls, call => Writes.Contains(call) || call == "ensure");
    }

    [Fact]
    public async System.Threading.Tasks.Task Busy_times_are_asked_in_three_windows_of_sixty_days()
    {
        Calendar.Busy.Add(new BusyTime(At(27, 9).AddDays(130), At(27, 12).AddDays(130)));

        await ForecastAsync();

        Assert.Equal(3, Calendar.Calls.Count(call => call == "busy"));
    }

    [Fact]
    public async System.Threading.Tasks.Task Calendar_switched_off_asks_google_nothing()
    {
        await ConnectAsync(enabled: false);

        var forecast = await ForecastAsync();
        var saved = await SaveAsync();

        Assert.Equal((GoogleUse.Off, GoogleUse.Off, true), (forecast.Google, saved.Google, saved.Saved));
        Assert.Empty(Calendar.Calls);
        Assert.Null((await SettingsAsync()).LastPush);
    }

    [Fact]
    public async System.Threading.Tasks.Task A_save_shows_the_stages_and_the_result_in_plain_words()
    {
        await SaveAsync();

        var events = (await EventsAsync()).OrderBy(item => item.Start).ThenBy(item => item.Title).ToList();

        Assert.Equal(
            [($"{Title}: implement (agent)", At(27, 8), false), ($"{Title}: implement (you)", At(27, 9), true), ($"Result: {Title}", At(27, 10), false)],
            events.Select(item => (item.Title, item.Start!.Value, item.Busy)));
        Assert.Equal("task:AT-930001|implement|user|0|20261127T0900Z|20261127T1000Z", events[1].Slot);
        Assert.True((await SettingsAsync()).LastPush!.Ok);
    }

    [Fact]
    public async System.Threading.Tasks.Task Saving_an_unchanged_schedule_writes_nothing_to_google()
    {
        await SaveAsync();
        Calendar.Calls.Clear();

        var again = await SaveAsync();

        Assert.False(again.Saved);
        Assert.DoesNotContain(Calendar.Calls, Writes.Contains);
    }

    [Fact]
    public async System.Threading.Tasks.Task An_event_the_user_moved_becomes_a_lock_and_stays()
    {
        await SaveAsync();
        await MoveAsync($"{Title}: implement (you)", At(30, 13), At(30, 14));

        var forecast = await ForecastAsync();
        await SaveAsync();
        var later = await ForecastAsync();

        var moved = SlotOf(forecast.Slots, SlotKinds.User);
        Assert.Equal((Utc(30, 13), Utc(30, 14), true), (moved.StartsAt, moved.EndsAt, moved.Locked));
        Assert.Equal(moved, SlotOf((await SavedAsync()).Slots, SlotKinds.User));
        Assert.Equal(moved, SlotOf(later.Slots, SlotKinds.User));
        Assert.Empty(later.Diff.AddedSlots);
        var shown = Assert.Single(await EventsAsync(), item => item.Title.EndsWith("(you)", StringComparison.Ordinal));
        Assert.Equal((At(30, 13), At(30, 14)), (shown.Start!.Value, shown.End!.Value));
    }

    [Fact]
    public async System.Threading.Tasks.Task A_requested_lock_wins_over_a_moved_event()
    {
        await SaveAsync();
        await MoveAsync($"{Title}: implement (you)", At(30, 13), At(30, 14));
        var asked = new SlotLock(null, Task, "implement", SlotKinds.User, At(30, 15), At(30, 16));

        var saved = await SaveAsync(Request with { Locks = [asked] });

        Assert.Equal(Utc(30, 15), SlotOf(saved.Slots, SlotKinds.User).StartsAt);
    }

    [Fact]
    public async System.Threading.Tasks.Task A_deleted_event_is_made_again_by_the_next_save()
    {
        await SaveAsync();
        var calendarId = (await SettingsAsync()).CalendarId;
        Calendar.Calendars[calendarId].RemoveAll(item => item.Title.EndsWith("(you)", StringComparison.Ordinal));
        Calendar.Calls.Clear();

        await SaveAsync();

        Assert.Equal(["insert"], Calendar.Calls.Where(Writes.Contains));
        Assert.Equal(3, (await EventsAsync()).Count);
    }

    [Fact]
    public async System.Threading.Tasks.Task A_calendar_deleted_in_google_is_made_again_with_its_events()
    {
        await SaveAsync();
        var first = (await SettingsAsync()).CalendarId;
        Calendar.Calendars.Remove(first);

        var saved = await SaveAsync();

        Assert.Equal(GoogleUse.Used, saved.Google);
        Assert.NotEqual(first, (await SettingsAsync()).CalendarId);
        Assert.Equal(3, (await EventsAsync()).Count);
    }

    [Fact]
    public async System.Threading.Tasks.Task Events_powerloom_did_not_write_are_left_alone()
    {
        await SaveAsync();
        var own = new CalendarEvent("own-event", null, "Dentist", At(27, 14), At(27, 15), true);
        Calendar.Calendars[(await SettingsAsync()).CalendarId].Add(own);

        await SaveAsync();

        Assert.Contains(own, await EventsAsync());
    }

    [Fact]
    public async System.Threading.Tasks.Task A_google_that_cannot_be_read_keeps_the_save_and_records_why()
    {
        Calendar.Refusal = Refused;

        var forecast = await ForecastAsync();
        var saved = await SaveAsync();

        Assert.Equal((GoogleUse.Failed, GoogleUse.Failed, true), (forecast.Google, saved.Google, saved.Saved));
        Assert.Equal(saved.Slots, (await SavedAsync()).Slots);
        var push = (await SettingsAsync()).LastPush!;
        Assert.False(push.Ok);
        Assert.Contains(Refused, push.Error);
        Assert.DoesNotContain(Calendar.Calls, Writes.Contains);
    }

    [Fact]
    public async System.Threading.Tasks.Task A_refused_write_keeps_the_save_and_the_next_save_writes_it()
    {
        Calendar.Refusal = Refused;
        Calendar.RefusedCall = "insert";

        var saved = await SaveAsync();
        var failed = (await SettingsAsync()).LastPush!;
        Calendar.Refusal = null;
        await SaveAsync();

        Assert.Equal((true, GoogleUse.Used, false), (saved.Saved, saved.Google, failed.Ok));
        Assert.Contains(Refused, failed.Error);
        Assert.True((await SettingsAsync()).LastPush!.Ok);
        Assert.Equal(3, (await EventsAsync()).Count);
    }

    [Fact]
    public async System.Threading.Tasks.Task Events_a_failed_write_left_behind_are_not_read_as_moved()
    {
        await SaveAsync();
        Clock.HeldAt = At(27, 11);
        Calendar.Refusal = Refused;
        Calendar.RefusedCall = "patch";
        await SaveAsync();
        Calendar.Refusal = null;

        var forecast = await ForecastAsync();

        Assert.DoesNotContain(forecast.Slots, slot => slot.Locked);
    }

    [Fact]
    public async System.Threading.Tasks.Task A_capped_write_says_what_is_left_and_the_next_save_writes_it()
    {
        var options = host.Host.Services.GetRequiredService<IOptions<ScheduleCalendarOptions>>().Value;
        var limit = options.MaxWritesPerSave;
        options.MaxWritesPerSave = 2;

        try
        {
            await SaveAsync();
            var capped = (await SettingsAsync()).LastPush!;
            await SaveAsync();

            Assert.Contains("1 changes are left", capped.Error);
            Assert.True((await SettingsAsync()).LastPush!.Ok);
            Assert.Equal(3, (await EventsAsync()).Count);
        }
        finally
        {
            options.MaxWritesPerSave = limit;
        }
    }

    [Fact]
    public async System.Threading.Tasks.Task Applying_a_proposal_writes_the_calendar()
    {
        var proposed = (await host.Host.PostJson(Request, $"{Path}/proposals").Receive<ProposedSchedule>())!;
        var before = Calendar.Calls.Count(Writes.Contains);
        var answers = new Dictionary<string, JsonElement> { ["decision"] = JsonSerializer.SerializeToElement("Apply") };
        var answer = new CloseRequest(null, CloseDecision.Done, null, false, Answers: answers);

        await host.Host.Scenario(scenario => scenario.Post.Json(answer).ToUrl($"/api/items/{proposed.ItemId}/close"));

        Assert.Equal((GoogleUse.Used, 0), (proposed.Forecast.Google, before));
        Assert.Equal(3, (await EventsAsync()).Count);
    }

    private static DateTimeOffset At(int day, int hour) => new(Utc(day, hour));

    private static PlannedSlot SlotOf(IReadOnlyList<PlannedSlot> slots, string kind) => Assert.Single(slots, slot => slot.Kind == kind);

    private async System.Threading.Tasks.Task<ScheduleForecast> ForecastAsync() => (await host.Host.PostJson<ForecastRequest>(Request, $"{Path}/forecast").Receive<ScheduleForecast>())!;

    private async System.Threading.Tasks.Task<ScheduleForecast> SaveAsync(SaveScheduleRequest? request = null) => (await host.Host.PutJson(request ?? Request, Path).Receive<ScheduleForecast>())!;

    private async System.Threading.Tasks.Task<SavedWorkSchedule> SavedAsync() => (await host.Host.GetAsJson<SavedWorkSchedule>(Path))!;

    private async System.Threading.Tasks.Task<List<CalendarEvent>> EventsAsync() => Calendar.Calendars[(await SettingsAsync()).CalendarId];

    private async System.Threading.Tasks.Task MoveAsync(string title, DateTimeOffset start, DateTimeOffset end)
    {
        var events = await EventsAsync();
        var index = events.FindIndex(item => item.Title == title);

        events[index] = events[index] with { Start = start, End = end };
    }

    private void ResetCalendar()
    {
        Calendar.Busy.Clear();
        Calendar.Calls.Clear();
        Calendar.Refusal = null;
        Calendar.RefusedCall = null;
    }

    private async System.Threading.Tasks.Task<GoogleCalendarSettings> SettingsAsync()
    {
        using var scope = host.Host.Services.CreateScope();

        return await scope.ServiceProvider.GetRequiredService<GoogleCalendarSettingsStore>().ReadAsync(Vault, CancellationToken.None);
    }

    private async System.Threading.Tasks.Task ConnectAsync(bool enabled)
    {
        using var scope = host.Host.Services.CreateScope();
        var account = new GoogleDriveSettings { ClientId = "client", ClientSecret = "secret", RefreshToken = "refresh", GrantedScopes = [.. GoogleScopes.Calendar] };

        await scope.ServiceProvider.GetRequiredService<GoogleDriveSettingsStore>().SaveAsync(Vault, account, CancellationToken.None);
        await scope.ServiceProvider.GetRequiredService<GoogleCalendarSettingsStore>().SaveAsync(Vault, new GoogleCalendarSettings { Enabled = enabled }, CancellationToken.None);
    }

    private async System.Threading.Tasks.Task SeedAsync()
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        if (!await db.Vaults.AnyAsync(vault => vault.Name == Vault))
            db.Vaults.Add(new Vault { Name = Vault, Features = "{}", CreatedAt = DateTime.UtcNow });

        db.LocalItems.Add(new LocalItem { Id = Task, Vault = Vault, Kind = "research", Status = ItemStatus.Open, Title = Title, Assignee = "agent", HeldBy = "[]" });
        db.TaskEstimates.Add(new TaskEstimate { TaskId = Task, Agent = "research", HumanHours = 1, Stages = Stages, Basis = "test" });

        await db.SaveChangesAsync();
    }

    private async System.Threading.Tasks.Task ForgetAsync()
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        await db.ScheduleSlots.Where(slot => slot.Vault == Vault).ExecuteDeleteAsync();
        await db.ScheduleSaves.Where(save => save.Vault == Vault).ExecuteDeleteAsync();
        await db.TaskEstimates.Where(estimate => estimate.Task.Vault == Vault).ExecuteDeleteAsync();
        await db.LocalItems.Where(item => item.Vault == Vault).ExecuteDeleteAsync();
    }
}
