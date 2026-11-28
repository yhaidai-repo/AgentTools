using PowerLoom.Features.Pbis.Notes.Models;
using PowerLoom.Features.Schedule;
using PowerLoom.Features.Schedule.Models;
using PowerLoom.Features.Vaults.WorkHours.Models;

namespace PowerLoom.Api.Tests.Schedule;

// The forecaster tests' inputs. The default now is a Friday morning before work, in the default work hours (Monday to
// Friday, 09:00–17:00 UTC).
internal static class ForecastData
{
    public static readonly DateTime FridayMorning = Utc(27, 8);

    public static CalibrationRatios Uncalibrated => new([], new CalibrationRatio(null, null, false));

    // A day of November 2026; the 27th is a Friday.
    public static DateTime Utc(int day, int hour, int minute = 0) => new(2026, 11, day, hour, minute, 0, DateTimeKind.Utc);

    public static EstimateStage Stage(string stage, decimal agentHours = 0, decimal userHours = 0) => new(stage, agentHours, userHours);

    public static ForecastItem Pbi(int id, params EstimateStage[] stages) => new(new ItemKey(id, null), null, false, null, Utc(1, 0).AddMinutes(id), stages, []);

    public static ForecastInput Input(params ForecastItem[] items) => new(items, Uncalibrated, [], 1, new WorkHoursSettings(), null, []);

    public static ForecastLock Lock(int pbi, string stage, string kind, DateTime startsAt, DateTime endsAt) => new(new PartKey(new ItemKey(pbi, null), stage, kind), startsAt, endsAt);

    public static Forecast Run(ForecastInput input, DateTime? now = null)
    {
        var forecast = ScheduleForecaster.Forecast(input, now ?? FridayMorning);

        Assert.True(forecast.Ok);

        return forecast.Value!;
    }

    public static (DateTime, DateTime)[] TimesOf(Forecast forecast, int pbi, string kind)
    {
        return forecast.Slots.Where(slot => slot.PbiId == pbi && slot.Kind == kind).Select(slot => (slot.StartsAt, slot.EndsAt)).ToArray();
    }
}
