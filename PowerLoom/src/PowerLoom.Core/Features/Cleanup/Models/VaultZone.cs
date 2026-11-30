namespace PowerLoom.Features.Cleanup.Models;

// A vault and the time zone saved in its Work hours (null: none saved).
public sealed record VaultZone(string Vault, string? TimeZone);
