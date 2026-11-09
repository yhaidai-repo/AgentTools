namespace PowerLoom.Domain.Pbis;

// A bug is reopened when ADO moves it from a finished state back to an open one (Resolved/Closed in the Agile process, Done/Removed
// in the others): it appears again, and is handed over again (user decision 2026-11-09). Whether the PBI's own pipeline status is
// closed (PipelineStatusRule: Done and Removed only) is another matter and unchanged.
public static class BugReopening
{
    private static readonly string[] Finished = ["Resolved", "Closed", "Done", "Removed"];

    public static bool IsReopened(string previousAdoState, string adoState) => Finished.Contains(previousAdoState) && !Finished.Contains(adoState);
}
