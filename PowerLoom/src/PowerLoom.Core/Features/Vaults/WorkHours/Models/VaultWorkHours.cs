namespace PowerLoom.Features.Vaults.WorkHours.Models;

// A vault and the Work hours JSON it saved (null: none saved).
public sealed record VaultWorkHours(string Vault, string? Settings);
