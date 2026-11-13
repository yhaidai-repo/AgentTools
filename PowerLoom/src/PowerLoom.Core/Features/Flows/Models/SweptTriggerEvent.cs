namespace PowerLoom.Features.Flows.Models;

// What the trigger sweep publishes again for one recorded event (PendingTriggerCronSource).
public sealed record SweptTriggerEvent(long Id, string Vault, string Trigger, string SubjectKey, string Payload);
