namespace PowerLoom.Domain.Pbis;

// QA reports an implementation bug as a Task under the PBI with [BUG] in its title (user decision 2026-10-09). A bug reported in
// PowerLoom is a PowerLoom work item of type Bug under the PBI (user decision 2026-11-11), found by its `bug` row, not by a marker.
public static class BugRule
{
    public const string Marker = "[BUG]";

    public const string WorkItemType = "Task";

    public const string ReportedType = "Bug";

    public static bool IsMarkedBug(string type, string title) => type == WorkItemType && HasMarker(title);

    private static bool HasMarker(string title) => title.Contains(Marker, StringComparison.OrdinalIgnoreCase);
}
