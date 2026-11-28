namespace PowerLoom.Features.Cleanup.Models;

// The log retention that applies, in days: the saved value, else the service's environment default, else the built-in one.
// UnattributedRunEventDays is the one for run events no vault owns, DeadLetterDays the one for dead letters (no environment default for either).
public sealed record LogRetention(int ToolCallDays, int DataAccessDays, int UnattributedRunEventDays, int DeadLetterDays);
