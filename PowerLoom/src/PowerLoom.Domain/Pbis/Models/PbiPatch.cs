namespace PowerLoom.Domain.Pbis.Models;

// A change to a PBI's own fields that need only a check of their value: only the fields sent (not null) change. A new field is added
// here, with its check and its write in PbiUpdates. The work branch has its own endpoint; its base is here too (empty clears it), so it
// can change without restating the branch.
public sealed record PbiPatch(string? BranchType = null, string? Base = null);
