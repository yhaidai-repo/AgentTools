namespace PowerLoom.Features.Cleanup.Models;

// What started a cleanup: the daily schedule, the user's Run now, or the vault's storage passing its limit. The stored
// report keeps the number (the config table's JSON has no enum names), so the values never change.
public enum CleanupTrigger
{
    Schedule = 0,
    Manual = 1,
    StorageLimit = 2,
}
