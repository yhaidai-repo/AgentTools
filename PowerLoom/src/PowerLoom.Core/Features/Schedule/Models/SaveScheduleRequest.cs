namespace PowerLoom.Features.Schedule.Models;

public sealed record SaveScheduleRequest(IReadOnlyList<StageRatio> Stages, CalibrationRatio UserTotal, IReadOnlyList<SlotLock>? Locks, string Actor, long? RunId)
    : ForecastRequest(Stages, UserTotal, Locks);
