namespace PowerLoom.Features.Schedule.Models;

// Whose time a slot takes: one of the agents' parallel runs, or the user's working hours.
public static class SlotKinds
{
    public const string Agent = "agent";

    public const string User = "user";
}
