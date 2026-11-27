using PowerLoom.Persistence.Entities;

namespace PowerLoom.Domain.Tasks.Models;

// The finished work a time question names. `Vault` is used when the marker has no PBI.
public sealed record TimeSpentSubject(string Title, string Vault, TimeSpentMarker Marker)
{
    public static TimeSpentSubject OfTask(LocalItem task) => new(task.Title, task.Vault, new TimeSpentMarker(null, task.PbiId, task.Id));
}
