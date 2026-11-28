using PowerLoom.MailIntegration.Settings;

namespace PowerLoom.MailIntegration.Features.Sync.Models;

// What a new mail of the vault can start, read once per run: the New mail flows and the link job.
public sealed record MailRules(IReadOnlyList<MailTriggerFlow> Flows, LinkJob LinkJob);
