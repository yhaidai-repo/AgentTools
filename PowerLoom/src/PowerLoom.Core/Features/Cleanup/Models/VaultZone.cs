namespace PowerLoom.Features.Cleanup.Models;

// A vault and the time zone its schedules run in: the one chosen in its Work hours, else this PC's.
public sealed record VaultZone(string Vault, string TimeZone);
