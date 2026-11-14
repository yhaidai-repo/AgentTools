namespace PowerLoom.Features.Docs.Facts;

// The days a fact may go without a re-check: the vault review skips it meanwhile, which saves its cost.
public static class FactPeriod
{
    public const int DefaultDays = 90;
    public const int MaxDays = 3650;

    public static string? ProblemOf(int? days)
    {
        if (days is null or >= 1 and <= MaxDays)
            return null;

        return $"The re-check period is 1 to {MaxDays} days.";
    }
}
