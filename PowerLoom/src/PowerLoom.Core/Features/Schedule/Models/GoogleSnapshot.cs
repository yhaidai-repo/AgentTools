using PowerLoom.Features.GoogleCalendar.Models;

namespace PowerLoom.Features.Schedule.Models;

// What Google said when a forecast asked. Use is a GoogleUse value; unless it is "used", Busy and Events are empty.
public sealed record GoogleSnapshot(string Use, string? Error, IReadOnlyList<BusyTime> Busy, IReadOnlyList<CalendarEvent> Events)
{
    public static readonly GoogleSnapshot Off = new(GoogleUse.Off, null, [], []);

    public static GoogleSnapshot Failed(string error) => new(GoogleUse.Failed, error, [], []);

    public static GoogleSnapshot Used(IReadOnlyList<BusyTime> busy, IReadOnlyList<CalendarEvent> events) => new(GoogleUse.Used, null, busy, events);
}
