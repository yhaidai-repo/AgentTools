namespace PowerLoom.Features.Schedule.Models;

// The part of the vault setting `currentSprintDates` (written by the ADO sync) the forecast reads.
public sealed record SprintDates(DateOnly? Finish);
