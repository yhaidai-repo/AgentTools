namespace PowerLoom.AdoIntegration.Features.SyncPbis.Models;

// The vault setting `currentSprintDates`; a date is null when ADO's iteration has none.
public sealed record CurrentSprintDates(string Path, DateOnly? Start, DateOnly? Finish);
