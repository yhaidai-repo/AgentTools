namespace PowerLoom.Features.Schedule.Models;

// Actual / estimate as the caller measured it (core estimateCalibration); the percentiles count only when calibrated.
public sealed record CalibrationRatio(double? P50, double? P80, bool Calibrated);
