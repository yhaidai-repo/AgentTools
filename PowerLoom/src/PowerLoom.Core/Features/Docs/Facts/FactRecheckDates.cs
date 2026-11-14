using PowerLoom.Contracts;
using PowerLoom.Features.Docs.Facts.Models;

namespace PowerLoom.Features.Docs.Facts;

// The date a fact is next re-checked: today plus the period the proposer gave, else the vault's. One clock reading gives the day the
// fact is recorded and the day it is re-checked after, so the period is exact.
public sealed class FactRecheckDates(FactSettingsStore settings, TimeProvider clock)
{
    private const string DateFormat = "yyyy-MM-dd";

    public DateOnly Today => DateOnly.FromDateTime(clock.GetUtcNow().UtcDateTime);

    public async Task<Outcome<FactDates>> AfterAsync(string vault, int? days, CancellationToken cancellation)
    {
        var problem = FactPeriod.ProblemOf(days);

        if (problem is not null)
            return Outcome<FactDates>.Failure(Problem.Invalid(problem));

        var period = days ?? (await settings.ReadAsync(vault, cancellation)).RecheckDays;
        var today = Today;

        return Outcome<FactDates>.Success(new FactDates(today, today.AddDays(period)));
    }

    public static string Format(DateOnly date) => date.ToString(DateFormat);
}
