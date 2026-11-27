namespace PowerLoom.Features.Cleanup.Models;

// One cleanup store's share of the vault's storage, named like the report's stores.
public sealed record StorageAreaUsage(string Store, long Bytes, string? Note);
