namespace PowerLoom.Features.Tasks.Schedules.Models;

// A schedule as the Tasks page saves it; `Id` null = a new one. It creates a task of `TaskType` for any agent that takes
// it (user decision 2026-10-14): `Name` is the task's title, and the rest is the task as the task form sends it. The cron is read in the vault's
// Work hours zone (this PC's when none is chosen): a schedule has no zone of its own, and a `timeZone` sent by an older client is ignored.
public sealed record ScheduleInput(int? Id, string Name, string Vault, string Cron, bool Enabled, string TaskType, string? Description, string? Pbi, List<string>? Repos);
