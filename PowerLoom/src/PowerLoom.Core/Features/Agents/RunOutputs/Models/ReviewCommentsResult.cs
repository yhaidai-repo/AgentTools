namespace PowerLoom.Features.Agents.RunOutputs.Models;

// The ids the new comments got, and how many comments still wait for a decision (open or answered) after the writes.
public sealed record ReviewCommentsResult(List<string> AddedIds, int Unresolved);
