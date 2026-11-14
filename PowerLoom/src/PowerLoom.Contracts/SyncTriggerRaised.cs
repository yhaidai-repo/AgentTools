namespace PowerLoom.Contracts;

// A sync of a vault saw something a flow can start from (the syncs always publish it). `SubjectKey` says which occurrence it is
// (a bug batch `parentId:` + a hash of its bugs, a new PBI `adoId`, a PR `prId`, new comments `prId:threads:hash`, a new draft its name):
// an event of a vault, trigger and subject is handled once.
public sealed record SyncTriggerRaised(string Vault, string Trigger, string SubjectKey, SyncTriggerPayload Payload) : IVaultScoped;
