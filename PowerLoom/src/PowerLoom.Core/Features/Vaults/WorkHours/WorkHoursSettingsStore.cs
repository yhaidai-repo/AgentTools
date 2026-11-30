using PowerLoom.Contracts;
using PowerLoom.Features.Vaults.WorkHours.Models;
using PowerLoom.Infrastructure.Scheduling;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Settings;

namespace PowerLoom.Features.Vaults.WorkHours;

public sealed class WorkHoursSettingsStore(PowerLoomDbContext db, HostTimeZone host)
{
    // The TypeScript side reads the same key (WORK_HOURS_KEY).
    public const string SettingsKey = "workHours";

    // What the user chose, or the shipped hours in this PC's zone (WorkHoursDefaults).
    public async Task<WorkHoursSettings> ReadAsync(string vault, CancellationToken cancellation) => WorkHoursDefaults.EffectiveOf(await VaultSettings.ReadAsync<WorkHoursSettings>(db, vault, SettingsKey, cancellation), host);

    public async Task<Outcome<WorkHoursSettings>> SaveAsync(string vault, WorkHoursSettings settings, CancellationToken cancellation)
    {
        var problem = WorkHoursRules.ProblemOf(settings);

        if (problem is not null)
            return Outcome<WorkHoursSettings>.Failure(Problem.Invalid(problem));

        var saved = WithOrderedDays(settings);

        await VaultSettings.SaveAsync(db, vault, SettingsKey, saved, cancellation);

        return Outcome<WorkHoursSettings>.Success(saved);
    }

    private static WorkHoursSettings WithOrderedDays(WorkHoursSettings settings) => new()
    {
        TimeZone = settings.TimeZone,
        Days = settings.Days.Distinct().Order().ToList(),
        Start = settings.Start,
        End = settings.End,
        Chosen = true,
    };
}
