namespace PowerLoom.Domain.Pbis.Models;

// A change to a PBI's own fields that need only a check of their value: only the fields sent (not null) change. A new field is added
// here, with its check and its write in PbiUpdates. Fields with rules of their own (the work branch) have their own endpoint.
public sealed record PbiPatch(string? BranchType = null);
