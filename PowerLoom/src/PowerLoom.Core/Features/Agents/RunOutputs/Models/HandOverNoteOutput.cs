namespace PowerLoom.Features.Agents.RunOutputs.Models;

// The block put above the hand-over task's body: the branch, its worktree and the pull request description.
public sealed record HandOverNoteOutput(string TaskId, string Block);
