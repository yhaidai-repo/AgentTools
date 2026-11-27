using NodaTime;
using NodaTime.Text;
using PowerLoom.Features.Vaults.WorkHours.Models;

namespace PowerLoom.Features.Schedule;

// The vault's working hours as points in time, in its time zone.
internal sealed class WorkingTime(WorkHoursSettings settings)
{
    private static readonly LocalTimePattern TimeOfDay = LocalTimePattern.CreateWithInvariantCulture("HH:mm");

    private readonly DateTimeZone _zone = DateTimeZoneProviders.Tzdb[settings.TimeZone];
    private readonly LocalTime _start = TimeOfDay.Parse(settings.Start).Value;
    private readonly LocalTime _end = TimeOfDay.Parse(settings.End).Value;

    public Duration DayLength => Duration.FromTicks(Period.Between(_start, _end, PeriodUnits.Ticks).Ticks);

    // The working windows from `from` to `until`, the first one cut to start no earlier than `from`.
    public IEnumerable<Interval> Between(Instant from, Instant until)
    {
        var first = from.InZone(_zone).Date.PlusDays(-1);
        var days = Period.Between(first, until.InZone(_zone).Date, PeriodUnits.Days).Days;

        // A locked slot may end past `until`: no window is left then.
        return Enumerable.Range(0, Math.Max(0, days + 1))
            .Select(offset => first.PlusDays(offset))
            .Where(date => settings.Days.Contains((int)date.DayOfWeek))
            .Select(WindowOn)
            .Where(window => window.End > from)
            .Select(window => new Interval(Instant.Max(window.Start, from), window.End));
    }

    // A time the clock skips (spring forward) moves ahead by the skipped length, which can pass the day's end.
    private Interval WindowOn(LocalDate date)
    {
        var start = _zone.AtLeniently(date + _start).ToInstant();
        var end = _zone.AtLeniently(date + _end).ToInstant();

        return new Interval(start, Instant.Max(start, end));
    }
}
