using PowerLoom.Features.Schedule.Models;

namespace PowerLoom.Features.Schedule;

public static class ForecastRequestRules
{
    private const double LargestRatio = 10_000;

    public static string? ProblemOf(ForecastRequest request)
    {
        if (request.Stages is null || request.UserTotal is null || request.Stages.Any(stage => stage?.Stage is null) || (request.Locks?.Contains(null!) ?? false))
            return "Give the calibration ratios: stages and userTotal.";

        return RatiosProblem(request) ?? (request.Locks ?? []).Select(LockProblem).FirstOrDefault(problem => problem is not null);
    }

    public static DateTime ToWholeMinute(DateTimeOffset time)
    {
        var utc = time.UtcDateTime;

        return utc.AddTicks(-(utc.Ticks % TimeSpan.TicksPerMinute));
    }

    private static string? RatiosProblem(ForecastRequest request)
    {
        if (request.Stages.Select(stage => stage.Stage).Distinct().Count() != request.Stages.Count)
            return "Give each stage's ratios once.";

        var usable = request.Stages.All(stage => IsUsable(stage.P50, stage.P80, stage.Calibrated))
            && IsUsable(request.UserTotal.P50, request.UserTotal.P80, request.UserTotal.Calibrated);

        return usable ? null : $"Calibrated ratios need p50 and p80, each from 0 to {LargestRatio}.";
    }

    private static bool IsUsable(double? p50, double? p80, bool calibrated) => !calibrated || (IsRatio(p50) && IsRatio(p80));

    private static bool IsRatio(double? ratio) => ratio is >= 0 and <= LargestRatio;

    private static string? LockProblem(SlotLock slot)
    {
        if (slot.PbiId is null == slot.TaskId is null)
            return "A lock names a PBI or a task: give pbiId or taskId.";

        if (slot.Kind is not (SlotKinds.Agent or SlotKinds.User) || slot.Stage is null || !EstimateStages.IsKnown(slot.Stage))
            return $"A lock needs a stage ({string.Join(", ", EstimateStages.InOrder)}) and a kind (agent or user).";

        return ToWholeMinute(slot.StartsAt) < ToWholeMinute(slot.EndsAt) ? null : "A lock must end at least a minute after it starts.";
    }
}
