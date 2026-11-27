namespace PowerLoom.Features.Schedule.Models;

// The accuracy of one stage's agent-hour estimates.
public sealed record StageRatio(string Stage, double? P50, double? P80, bool Calibrated);
