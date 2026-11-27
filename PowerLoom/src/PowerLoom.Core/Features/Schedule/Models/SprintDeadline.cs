namespace PowerLoom.Features.Schedule.Models;

// What makes an item late: the current sprint's PBIs and its finish, a day in the work hours' time zone.
public sealed record SprintDeadline(DateOnly? Finish, string TimeZone, IReadOnlySet<int> SprintPbis);
