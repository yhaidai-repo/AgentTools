using NodaTime;
using PowerLoom.Features.Schedule.Models;

namespace PowerLoom.Features.Schedule;

// What estimated hours are multiplied by in one placement pass.
internal sealed class DurationFactors
{
    // Assumption: without calibration, work may take half as long again as estimated.
    private const double UncalibratedBound = 1.5;

    public static readonly Duration Horizon = Duration.FromDays(3650);

    private readonly Dictionary<string, double> _agentByStage;
    private readonly double _uncalibrated;
    private readonly double _user;

    private DurationFactors(Dictionary<string, double> agentByStage, double user, double uncalibrated)
    {
        _agentByStage = agentByStage;
        _user = user;
        _uncalibrated = uncalibrated;
    }

    public static DurationFactors Typical(CalibrationRatios ratios) => Of(ratios, stage => stage.P50, ratios.UserTotal.P50, uncalibrated: 1);

    public static DurationFactors Bound(CalibrationRatios ratios) => Of(ratios, stage => stage.P80, ratios.UserTotal.P80, UncalibratedBound);

    public Duration Agent(string stage, decimal hours) => Scaled(hours, _agentByStage.GetValueOrDefault(stage, _uncalibrated));

    public Duration User(decimal hours) => Scaled(hours, _user);

    private static DurationFactors Of(CalibrationRatios ratios, Func<StageRatio, double?> percentile, double? userPercentile, double uncalibrated)
    {
        var agentByStage = ratios.Stages.Where(stage => stage.Calibrated).ToDictionary(stage => stage.Stage, stage => percentile(stage) ?? uncalibrated);
        var user = ratios.UserTotal.Calibrated ? userPercentile ?? uncalibrated : uncalibrated;

        return new DurationFactors(agentByStage, user, uncalibrated);
    }

    // Whole minutes, rounded up; estimated work never shrinks to nothing, so both passes plan the same parts.
    private static Duration Scaled(decimal hours, double factor)
    {
        if (hours <= 0)
            return Duration.Zero;

        var minutes = Math.Clamp(Math.Ceiling(hours * (decimal)factor * 60), 1, (decimal)Horizon.TotalMinutes);

        return Duration.FromMinutes((long)minutes);
    }
}
