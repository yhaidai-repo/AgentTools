namespace PowerLoom.Features.Flows.Models;

// The newest schedule event recorded for a flow (internal: not part of the API): its subject key, `<flow>:<occurrence minute>`; null for none.
public sealed record LastScheduleEvent(string FlowId, string? LastKey);
