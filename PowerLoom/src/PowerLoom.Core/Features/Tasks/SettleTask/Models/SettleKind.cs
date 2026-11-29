namespace PowerLoom.Features.Tasks.SettleTask.Models;

// How a committed run leaves its task that is still in progress: waiting for items, released because everything it named is closed
// already, (a budget stop) keeping what it waits for in data.dependsOn while it stays blocked by its end, or ending partial with
// nothing to wait for: the first such result in a row runs it once more (Rerun), a later one only keeps the count (Partial).
public enum SettleKind
{
    Wait,
    Release,
    Budget,
    Rerun,
    Partial,
}
