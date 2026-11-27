using PowerLoom.Features.Vaults.WorkHours.Models;

namespace PowerLoom.Features.Schedule.Models;

// Everything a forecast depends on besides the time it is made at. Lanes: how many agent runs go in parallel.
public sealed record ForecastInput(
    IReadOnlyList<ForecastItem> Items,
    CalibrationRatios Ratios,
    IReadOnlyList<ForecastLock> Locks,
    int Lanes,
    WorkHoursSettings WorkHours,
    DateOnly? SprintFinish);
