namespace PowerLoom.Features.Tasks.ReportBug.Models;

// The parent PBI as a link or id, and the bug in the reporter's words; `Actor` for status_history ("human", a CLI).
// `ReportingTaskId`: the task of the run that found the bug, when an agent reports it; a task of a flow execution means the
// flow handles the bug through its calls (user decision 2026-11-09), so it fires no trigger and joins no batch.
public sealed record ReportBugRequest(string Parent, string Title, string? DescriptionMd, int? Priority, string? Actor, string? ClientRequestId = null, string? ReportingTaskId = null);
