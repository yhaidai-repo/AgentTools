namespace PowerLoom.Features.Schedule.Models;

public record ForecastRequest(IReadOnlyList<StageRatio> Stages, CalibrationRatio UserTotal, IReadOnlyList<SlotLock>? Locks);
