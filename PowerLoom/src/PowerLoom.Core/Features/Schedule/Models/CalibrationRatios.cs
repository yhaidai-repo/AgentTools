namespace PowerLoom.Features.Schedule.Models;

// The body shape of core's EstimateCalibration.
public sealed record CalibrationRatios(IReadOnlyList<StageRatio> Stages, CalibrationRatio UserTotal);
