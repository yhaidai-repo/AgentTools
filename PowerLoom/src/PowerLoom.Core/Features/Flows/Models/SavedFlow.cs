using PowerLoom.Contracts;
using PowerLoom.Domain.Tasks;

namespace PowerLoom.Features.Flows.Models;

public sealed record SavedFlow(string Id, string Vault, string Name, int Version, FlowDefinitionInput Definition, DateTime CreatedAt, DateTime UpdatedAt, string? Trigger = null, string Approval = RunConfigs.Ask, MailTriggerFilter? TriggerFilter = null, string? Description = null, FlowSchedule? Schedule = null);
