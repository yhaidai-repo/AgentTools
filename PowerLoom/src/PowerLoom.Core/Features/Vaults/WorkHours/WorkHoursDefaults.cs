using PowerLoom.Features.Vaults.WorkHours.Models;
using PowerLoom.Infrastructure.Scheduling;

namespace PowerLoom.Features.Vaults.WorkHours;

// What a vault's Work hours are when the user never chose them (user decision 2026-12-01: the zone is the PC's, not UTC). Saved hours that
// still equal the shipped ones (UTC, Monday to Friday, 09:00-17:00) count as never chosen too: before this rule the shipped hours were
// saved as they were, so a vault that has them stored is no more the user's choice than one with nothing stored. The TypeScript side
// applies the same rule (packages/core/src/workHours.ts).
public static class WorkHoursDefaults
{
    public static WorkHoursSettings EffectiveOf(WorkHoursSettings? saved, HostTimeZone host) => IsChosen(saved) ? saved! : new WorkHoursSettings { TimeZone = host.Id };

    // The zone schedules run in: the chosen one when PowerLoom can read it, else the PC's.
    public static string ZoneOf(WorkHoursSettings? saved, HostTimeZone host) => IsChosen(saved) && CronDue.IsValid("* * * * *", saved!.TimeZone) ? saved.TimeZone : host.Id;

    public static bool IsChosen(WorkHoursSettings? saved) => saved is not null && !IsShipped(saved);

    public static bool IsShipped(WorkHoursSettings saved)
    {
        var shipped = new WorkHoursSettings();

        return saved.TimeZone == shipped.TimeZone
            && saved.Start == shipped.Start
            && saved.End == shipped.End
            && saved.Days.Distinct().Order().SequenceEqual(shipped.Days);
    }
}
