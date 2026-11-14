namespace PowerLoom.Features.Reviews.FixTask.Models;

// One open comment of a review as the fix task lists it: where it is, the issue and the person's answer (null while they haven't answered).
public sealed record ReviewFixComment(string Id, string File, int StartLine, int EndLine, string Severity, string Issue, string? Answer);
