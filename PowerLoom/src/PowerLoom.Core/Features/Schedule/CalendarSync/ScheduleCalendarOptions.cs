namespace PowerLoom.Features.Schedule.CalendarSync;

public sealed class ScheduleCalendarOptions
{
    public const string Section = "ScheduleCalendar";

    // How many events one save adds, changes or removes at most; the next save writes what is left.
    public int MaxWritesPerSave { get; set; } = 500;
}
