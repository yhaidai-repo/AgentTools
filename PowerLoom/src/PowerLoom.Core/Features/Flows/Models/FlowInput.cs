using PowerLoom.Contracts;

namespace PowerLoom.Features.Flows.Models;

// A flow as the Flow app saves it; `Id` null = a new one. A changed flow keeps its vault. `Trigger` (FlowTriggers) is the sync
// event that starts the flow: null keeps the flow's own, "none" clears it. `Approval` ("ask" or "auto") applies to every
// execution of the flow: null keeps the flow's own ("ask" for a new one). `TriggerFilter` is the trigger's own setting (New mail: sender,
// subject): null keeps the flow's own, and it is dropped when the trigger is not New mail.
// `Description` is the flow's one-line purpose (at most 200 characters): null keeps the flow's own, blank clears it.
// `Schedule` is the Schedule trigger's setting (cron and time zone): null keeps the flow's own while it stays on that trigger, and it is dropped for any other trigger.
public sealed record FlowInput(string? Id, string Vault, string Name, FlowDefinitionInput Definition, string? Trigger = null, string? Approval = null, MailTriggerFilter? TriggerFilter = null, string? Description = null, FlowSchedule? Schedule = null);
