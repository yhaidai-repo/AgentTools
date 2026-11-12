namespace PowerLoom.Infrastructure.Backlog.Moving;

// Where stage 1's layout put what the tree now places elsewhere: a run's result as one note beside its task's folder. Only the
// move reads these; nothing writes them any more.
public static class LegacyBacklogPaths
{
    // `<pbi folder>/tasks/<task>/RUN-<n>.md`; a result whose task is gone, `<pbi folder>/tasks/RUN-<n>.md`.
    public static string ResultNote(string pbiFolder, string? taskId, int resultId, long? runId)
    {
        return $"{pbiFolder}/tasks/{(taskId is null ? "" : $"{taskId}/")}{ResultFileName(resultId, runId)}";
    }

    // The old note's name: `RUN-<n>.md`, or `RESULT-<id>.md` once the run is deleted.
    public static string ResultFileName(int resultId, long? runId) => runId is null ? $"RESULT-{resultId}.md" : $"RUN-{runId}.md";
}
