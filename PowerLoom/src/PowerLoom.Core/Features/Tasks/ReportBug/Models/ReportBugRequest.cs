namespace PowerLoom.Features.Tasks.ReportBug.Models;

// The parent PBI as a link or id, and the bug in the reporter's words; `Actor` for status_history ("human", a CLI).
// `ReportingTaskId`: the task of the run that found the bug, when an agent reports it; a task of a flow execution means the
// flow handles the bug through its calls (user decision 2026-11-09), so it publishes no event. `ReportingRunId`: the run that found it,
// when the reporter knows it (it must be a run of that task); left out, the task's latest run is the bug's. `ClientRequestId`: makes a
// retried report return the bug it made.
public sealed record ReportBugRequest(string Parent, string Title, string? DescriptionMd, int? Priority, string? Actor, string? ClientRequestId = null, string? ReportingTaskId = null, long? ReportingRunId = null);
