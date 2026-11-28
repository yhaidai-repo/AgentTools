namespace PowerLoom.Features.Schedule.Models;

// What a forecast asks other systems for: the runner's parallel runs and Google's calendar.
public sealed record ForecastSources(Capacity Capacity, GoogleSnapshot Google);
