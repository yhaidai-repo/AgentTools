using PowerLoom.Contracts;

namespace PowerLoom.MailIntegration.Features.Sync.Models;

// A flow of the vault whose trigger is New mail, with its filter.
public sealed record MailTriggerFlow(string FlowId, MailTriggerFilter Filter);
