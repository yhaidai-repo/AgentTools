namespace PowerLoom.Features.Schedule.Models;

// When an item's implementation starts and its result is there. Late: a PBI of the current sprint whose result's day, in the
// work hours' time zone, is after the sprint's finish.
public sealed record ItemDates(
    int? PbiId,
    string? TaskId,
    DateTime ImplementationStart,
    DateTime Result,
    DateTime BoundImplementationStart,
    DateTime BoundResult,
    bool Late);
