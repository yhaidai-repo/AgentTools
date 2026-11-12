namespace PowerLoom.Infrastructure.Backlog;

// The names notes go by in links and frontmatter, and the paths outside the work tree (the index, the template, chat and
// review notes). Where a PBI's, task's or result's file lives is BacklogTree's, and nothing else computes it.
public static class BacklogPaths
{
    public const string IndexPath = "backlog-index.md";
    public const string PbiTemplatePath = "_templates/pbi.md";

    public static string PbiNoteName(int adoId) => BacklogTree.PbiName(adoId);

    public static string RefinementNoteName(int adoId) => $"{PbiNoteName(adoId)}-refinement";

    public static string DesignNoteName(int adoId) => $"{PbiNoteName(adoId)}-design";

    // A run's result is named by its run (unique across the vault); by its row once the run is deleted.
    public static string ResultNoteName(int resultId, long? runId) => runId is null ? $"RESULT-{resultId}" : $"RUN-{runId}";

    public static string AttachmentRef(int attachmentId) => BacklogTree.AttachmentRef(attachmentId);

    public static string ReviewNoteName(int prId) => $"PR-{prId}";

    public static string ChatNotePath(string kind, string id) => $"chats/{kind}-{id}.md";
}
