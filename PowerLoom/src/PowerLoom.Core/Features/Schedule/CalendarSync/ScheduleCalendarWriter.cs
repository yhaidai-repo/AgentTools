using Microsoft.Extensions.Options;
using PowerLoom.Features.GoogleCalendar;
using PowerLoom.Features.GoogleCalendar.Models;
using PowerLoom.Features.Schedule.Models;
using PowerLoom.Infrastructure.Google;

namespace PowerLoom.Features.Schedule.CalendarSync;

// Shows a vault's saved schedule in its PowerLoom calendar and records how that went (`lastPush`). Call it after the save
// is committed: a failing Google never undoes a save.
public sealed class ScheduleCalendarWriter(
    VaultCalendar calendar, GoogleCalendarSettingsStore settingsStore, ICalendarApi api, ScheduleInputReader inputs, ScheduleStore schedules,
    ScheduleTitles titles, CalendarWriteTurns turns, IOptions<ScheduleCalendarOptions> options, TimeProvider clock)
{
    private const string NotRead = "The calendar wasn't updated, because Google couldn't be read and events you moved would be overwritten.";
    private const string NotWritten = "The calendar wasn't fully updated.";

    public async Task WriteAsync(string vault, GoogleSnapshot read, CancellationToken cancellation)
    {
        if (read.Use == GoogleUse.Off)
            return;

        if (read.Use == GoogleUse.Failed)
        {
            await RecordAsync(vault, $"{NotRead} {read.Error}", cancellation);

            return;
        }

        var account = await calendar.OpenAsync(vault, cancellation);

        if (account is not null)
            await turns.RunAsync(vault, () => WriteInTurnAsync(vault, account, cancellation), cancellation);
    }

    private async Task WriteInTurnAsync(string vault, CalendarAccount account, CancellationToken cancellation)
    {
        try
        {
            await RecordAsync(vault, await ShowSavedAsync(vault, account, cancellation), cancellation);
        }
        catch (GoogleRequestException error)
        {
            await RecordAsync(vault, $"{NotWritten} {error.Message}", cancellation);
        }
    }

    // What is left to say when not every change was written, else null.
    private async Task<string?> ShowSavedAsync(string vault, CalendarAccount account, CancellationToken cancellation)
    {
        var now = clock.GetUtcNow();
        var calendarId = await calendar.EnsureAsync(vault, account, cancellation);
        var planned = await PlannedAsync(vault, now.UtcDateTime, cancellation);
        var existing = await api.ListEventsAsync(account, calendarId, now, cancellation);
        var changes = EventChanges.Between(planned, existing);
        var limit = options.Value.MaxWritesPerSave;

        foreach (var change in changes.Take(limit))
            await ApplyAsync(account, calendarId, change, cancellation);

        return changes.Count > limit ? $"{NotWritten} {changes.Count - limit} changes are left; the next save writes them." : null;
    }

    private async Task<IReadOnlyList<PlannedEvent>> PlannedAsync(string vault, DateTime now, CancellationToken cancellation)
    {
        var context = await inputs.ContextAsync(vault, cancellation);
        var saved = await schedules.ReadAsync(vault, context, cancellation);
        var names = await titles.OfAsync(saved.Items.Select(item => new ItemKey(item.PbiId, item.TaskId)).ToList(), cancellation);

        return PlannedEvents.Of(saved, names, now);
    }

    private Task ApplyAsync(CalendarAccount account, string calendarId, EventChange change, CancellationToken cancellation) => change switch
    {
        { EventId: null, Draft: { } draft } => api.InsertEventAsync(account, calendarId, draft, cancellation),
        { EventId: { } id, Draft: { } draft } => api.PatchEventAsync(account, calendarId, id, draft, cancellation),
        _ => api.DeleteEventAsync(account, calendarId, change.EventId!, cancellation),
    };

    // Read again right before saving: the switch or the calendar id may have changed while Google was called.
    private async Task RecordAsync(string vault, string? error, CancellationToken cancellation)
    {
        var settings = await settingsStore.ReadAsync(vault, cancellation);

        settings.LastPush = new CalendarPush(clock.GetUtcNow(), error is null, error);
        await settingsStore.SaveAsync(vault, settings, cancellation);
    }
}
