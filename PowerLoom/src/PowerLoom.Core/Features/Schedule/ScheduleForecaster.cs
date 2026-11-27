using NodaTime;
using PowerLoom.Contracts;
using PowerLoom.Features.Schedule.Models;

namespace PowerLoom.Features.Schedule;

// The schedule of a vault's open work: pure, so the same input at the same time gives the same slots. It places everything
// twice, with the typical durations and with their bounds, so a delay carries over to the later stages and items.
public static class ScheduleForecaster
{
    public static Outcome<Forecast> Forecast(ForecastInput input, DateTime now)
    {
        if (new WorkingTime(input.WorkHours).DayLength < UserCalendar.MinimumChunk)
            return Outcome<Forecast>.Failure(Problem.Invalid("The work day is shorter than 30 minutes: make the work hours longer to plan the user's time."));

        var start = NextWholeMinute(now);
        var ordered = ForecastOrder.Sort(input.Items);
        var typical = PlacementPass.Run(input, ordered, DurationFactors.Typical(input.Ratios), start);
        var bound = PlacementPass.Run(input, ordered, DurationFactors.Bound(input.Ratios), start);

        if (typical is null || bound is null)
            return Outcome<Forecast>.Failure(Problem.Invalid("The open work does not fit into the next ten years: check the estimates, work hours and ratios."));

        var slots = SlotOrder.Sort(typical.SelectMany(part => SlotsOf(part.Key, part.Value, bound[part.Key])));

        return Outcome<Forecast>.Success(new Forecast(slots, ItemDatesRules.Of(slots, DeadlineOf(input))));
    }

    private static SprintDeadline DeadlineOf(ForecastInput input)
    {
        var sprintPbis = input.Items.Where(item => item.InCurrentSprint).Select(item => item.Key.PbiId).OfType<int>().ToHashSet();

        return new SprintDeadline(input.SprintFinish, input.WorkHours.TimeZone, sprintPbis);
    }

    // Slots start and end on whole minutes, so a saved one reads back equal to a computed one.
    private static Instant NextWholeMinute(DateTime now)
    {
        var ticks = (now.Ticks + TimeSpan.TicksPerMinute - 1) / TimeSpan.TicksPerMinute * TimeSpan.TicksPerMinute;

        return Instant.FromDateTimeUtc(new DateTime(ticks, DateTimeKind.Utc));
    }

    private static IEnumerable<PlannedSlot> SlotsOf(PartKey part, List<PlacedTime> typical, List<PlacedTime> bound)
    {
        var boundStart = bound.Min(placed => placed.Time.Start).ToDateTimeUtc();
        var boundEnd = bound.Max(placed => placed.Time.End).ToDateTimeUtc();

        return typical.Select(placed => new PlannedSlot(
            part.Item.PbiId, part.Item.TaskId, part.Stage, part.Kind,
            placed.Time.Start.ToDateTimeUtc(), placed.Time.End.ToDateTimeUtc(), boundStart, boundEnd, placed.Locked));
    }
}
