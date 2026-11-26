using System.Globalization;

namespace PowerLoom.Features.Reviews.FixTask;

// How a fix task names a linked work item next to its review comment ids (RC-…): `WI-<id>`. The run's block reads the same form (fixWorkItemIds.ts).
public static class ReviewFixItemIds
{
    private const string Prefix = "WI-";

    public static string Of(int adoId) => $"{Prefix}{adoId}";

    public static bool IsWorkItem(string id) => id.StartsWith(Prefix, StringComparison.Ordinal);

    public static int NumberOf(string id) => int.Parse(id[Prefix.Length..], CultureInfo.InvariantCulture);
}
