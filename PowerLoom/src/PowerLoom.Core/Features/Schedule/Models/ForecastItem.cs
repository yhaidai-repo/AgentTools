using PowerLoom.Features.Pbis.Notes.Models;

namespace PowerLoom.Features.Schedule.Models;

// One open PBI or task as the forecaster sees it: its order and its latest estimate. FinishedKinds are the task kinds with a
// done task and none left to do.
public sealed record ForecastItem(
    ItemKey Key,
    int? Priority,
    bool InCurrentSprint,
    double? BacklogPriority,
    DateTime CreatedAt,
    IReadOnlyList<EstimateStage> Estimate,
    IReadOnlyList<string> FinishedKinds);
