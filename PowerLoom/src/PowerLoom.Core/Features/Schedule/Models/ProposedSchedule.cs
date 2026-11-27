namespace PowerLoom.Features.Schedule.Models;

// The forecast a proposal is about and the item that asks the user; ItemId is null when there is nothing to apply.
public sealed record ProposedSchedule(ScheduleForecast Forecast, string? ItemId);
