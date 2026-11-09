namespace PowerLoom.Contracts;

// A sync's new bugs of one parent PBI are handed over as one new refinement task on the parent, listing them (user decision
// 2026-11-09). A later bug goes in a later group, never into an earlier task.
public sealed record QueueBugBatch(string Vault, int ParentId, IReadOnlyList<int> BugIds) : IVaultScoped;
