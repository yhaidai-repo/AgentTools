namespace PowerLoom.Features.Flows.Models;

public sealed class FlowTriggerOptions
{
    public const string Section = "FlowTriggers";

    // An event that waits longer for the active execution on its PBI (one that waits on a person can take days) ends as failed.
    public int MaxWaitDays { get; set; } = 7;

    public TimeSpan MaxWait => TimeSpan.FromDays(MaxWaitDays);
}
