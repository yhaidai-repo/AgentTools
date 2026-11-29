namespace PowerLoom.Features.Flows.Models;

// A flow's schedule as `flow.schedule` keeps it (internal: the API shows FlowSchedule): the setting, and when it was saved, so a missed
// occurrence from before the flow had this schedule is never run (a row from before this field uses the flow's own update time).
public sealed record StoredFlowSchedule(string Cron, string TimeZone, DateTime? SavedAt = null);
