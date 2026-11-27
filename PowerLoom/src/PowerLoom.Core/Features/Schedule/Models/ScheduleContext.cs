using PowerLoom.Features.Vaults.WorkHours.Models;

namespace PowerLoom.Features.Schedule.Models;

// The vault's work hours and current sprint, as a forecast and the saved schedule use them.
public sealed record ScheduleContext(WorkHoursSettings WorkHours, string? SprintPath, DateOnly? SprintFinish);
