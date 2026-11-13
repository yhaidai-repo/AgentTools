namespace PowerLoom.AdoIntegration.Features.SyncPbis.Models;

// What a sync request asks for: the vault's sprint (Backlog → Sync now, the sync cron) or the mail sync (Backlog → Import now: the
// connected mailboxes are read, which is the Mail integration's SyncMail).
public enum SyncSources
{
    Sprint,
    Imports,
}
