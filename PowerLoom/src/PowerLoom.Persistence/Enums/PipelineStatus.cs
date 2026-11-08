namespace PowerLoom.Persistence.Enums;

// PostgreSQL enum `pipeline_status`; the labels are the kebab-case of the member names (KebabCaseNameTranslator).
// A PBI has no status per task type (user decision 2026-11-08): InProgress covers refinement, research and planning;
// the task's own status says whether it waits or runs.
public enum PipelineStatus
{
    New,
    InProgress,
    WaitingHuman,
    ReadyForDev,
    // Also the test stage (user decision 2026-10-21, 2026-11-08): a test task waits and runs while the PBI is in development.
    Development,
    Tested,
    TestFailed,
    Done,
    Stale,
    Closed,
}
