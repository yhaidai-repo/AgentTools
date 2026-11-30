namespace PowerLoom.Features.Vaults.Add.Models;

/// <summary>The zone the Vault review agent's pick-up is read in (null: UTC) and whether the vaults named different ones.</summary>
public sealed record AgentZone(string? TimeZone, bool VaultsDiffer);
