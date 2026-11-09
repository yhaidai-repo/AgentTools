namespace PowerLoom.Domain.Pbis;

// How a bug batch lists its bugs (id, title, repro steps): in a flow's start tasks and in the parent's refinement task.
public static class BugBatchText
{
    public const string Paragraphs = "\n\n";

    public static string Listing(IEnumerable<(int AdoId, string Title, string? Description)> bugs)
    {
        return string.Join(Paragraphs, bugs.Select(bug => string.Join("\n", new[] { $"Bug {bug.AdoId}: {bug.Title}", bug.Description }.Where(line => !string.IsNullOrWhiteSpace(line)))));
    }
}
