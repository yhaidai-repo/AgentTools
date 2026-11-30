using Wolverine;

namespace PowerLoom.Infrastructure.Scheduling.Models;

// What one tick shares between its sources: the bus, the record of the last runs, and what it read from it (null when unreadable).
internal sealed record TickContext(IMessageBus Bus, ScheduleFireStore Fires, IReadOnlyDictionary<string, DateTimeOffset>? Fired);
