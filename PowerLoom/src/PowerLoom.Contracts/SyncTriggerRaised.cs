namespace PowerLoom.Contracts;

// A sync of a vault set to be handled by Flow saw something a flow can start from. `SubjectKey` says which occurrence it is
// (a bug batch `parentId:` + a hash of its bugs, a new PBI or ADO Task `adoId`, a PR `prId`, new comments `prId:threads:hash`):
// an event of a vault, trigger and subject is handled once.
public sealed record SyncTriggerRaised(string Vault, string Trigger, string SubjectKey, SyncTriggerPayload Payload) : IVaultScoped;
