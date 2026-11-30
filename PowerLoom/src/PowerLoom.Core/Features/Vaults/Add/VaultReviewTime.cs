namespace PowerLoom.Features.Vaults.Add;

// When the vault review happens (user decision 2026-11-30: times are the user's own, not UTC, as the cleanup's 21:00): each vault's
// schedule creates its task at 21:00 in the vault's Work hours time zone, and the Vault review agent picks the tasks up at 21:15 in the
// zone of the vaults, so every vault's task starts that evening. A schedule is read in its vault's zone (it has none saved with it); the agents
// are shared by every vault, so they take the first vault's zone (VaultZones.AgentZoneOf). A vault that chose no zone has this PC's (user
// decision 2026-12-01), which is also the agents' zone while there is no vault.
public static class VaultReviewTime
{
    public const string TaskCron = "0 21 * * *";
    public const string PickUpCron = "15 21 * * *";
    public const string AgentId = "vault-review";
}
