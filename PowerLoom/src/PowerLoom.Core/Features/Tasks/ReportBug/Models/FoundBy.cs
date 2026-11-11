using PowerLoom.Domain.Pbis.Models;

namespace PowerLoom.Features.Tasks.ReportBug.Models;

// Where a reported bug was found, as far as the reporting task tells: what it is linked to, and the flow execution whose task found it
// (the execution handles the bug through its calls: no event is published).
public sealed record FoundBy(BugOrigin Origin, string? ExecutionId)
{
    public static readonly FoundBy Unknown = new(BugOrigin.Unknown, null);
}
