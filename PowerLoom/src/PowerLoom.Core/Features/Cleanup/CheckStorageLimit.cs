using PowerLoom.Contracts;

namespace PowerLoom.Features.Cleanup;

// The hourly look at a vault's storage while it has a limit: past the limit, the cleanup starts without waiting for the daily cleanup.
public sealed record CheckStorageLimit(string Vault) : IVaultScoped;
