namespace PowerLoom.Contracts;

// A task that belongs to no PBI changed (created, edited, run, given a file): its notes in the backlog's tasks/ are rendered
// again. PbiChanged does this for the tasks of a PBI.
public sealed record TaskChanged(string Vault, string ItemId) : IVaultScoped;
