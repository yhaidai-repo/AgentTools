using PowerLoom.Features.Schedule.Models;

namespace PowerLoom.Features.Schedule;

// The order items are placed in: their own priority (1 first), then the current sprint, backlog order and age. The ids at
// the end keep equal items in the same order every time.
public static class ForecastOrder
{
    public static IReadOnlyList<ForecastItem> Sort(IEnumerable<ForecastItem> items)
    {
        return items
            .OrderBy(item => item.Priority is null)
            .ThenBy(item => item.Priority)
            .ThenByDescending(item => item.InCurrentSprint)
            .ThenBy(item => item.BacklogPriority is null)
            .ThenBy(item => item.BacklogPriority)
            .ThenBy(item => item.CreatedAt)
            .ThenBy(item => item.Key.PbiId)
            .ThenBy(item => item.Key.TaskId, StringComparer.Ordinal)
            .ToList();
    }
}
