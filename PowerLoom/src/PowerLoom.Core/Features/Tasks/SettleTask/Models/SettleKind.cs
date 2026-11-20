namespace PowerLoom.Features.Tasks.SettleTask.Models;

// How a committed run leaves its task that is still in progress: waiting for items, released because everything it named is closed
// already, or (a budget stop) keeping what it waits for in data.dependsOn while it stays blocked by its end.
public enum SettleKind
{
    Wait,
    Release,
    Budget,
}
