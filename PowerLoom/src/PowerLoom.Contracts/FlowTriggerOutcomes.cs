namespace PowerLoom.Contracts;

// What became of a recorded sync event (`flow_trigger_event.outcome`).
public static class FlowTriggerOutcomes
{
    // Recorded, its flows not run yet (or not all).
    public const string Pending = "pending";

    // A flow was refused because the event's PBI has an active execution (`waiting_for`); it is tried again once that one ends, and
    // given up as failed after FlowTriggerOptions.MaxWaitDays.
    public const string Waiting = "waiting";

    // Claimed by the one message that is running its flows (`claimed_at`); a second message for the event leaves it alone. A claim that
    // never finishes (a crash) is resumed after FlowTriggerEvents.ClaimStaleMinutes.
    public const string Running = "running";

    // At least one flow started an execution (they carry the event's id).
    public const string Started = "started";

    // Some flows started and another threw: the event is resumed (only the flows without an execution run again).
    public const string Partial = "partial";

    // No flow of the vault listens to the trigger: recorded, nothing else (user decision 2026-11-09).
    public const string NoFlow = "no-flow";

    // Flows listen, but none could start (the detail says why); resumed if one threw.
    public const string Failed = "failed";

    // Counted as seen without firing: an ADO Task or a PBI that was there before the vault's detection began.
    public const string Seeded = "seeded";

    // Flows listen, but each was left out on purpose (the detail says why): a draft that already has an unfinished docs task.
    public const string Skipped = "skipped";
}
