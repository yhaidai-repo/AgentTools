using PowerLoom.Features.Pbis.Notes.Models;
using PowerLoom.Features.Schedule.Models;
using PowerLoom.Persistence.Items;

namespace PowerLoom.Features.Schedule;

// The stages still ahead of an item: its estimate's, in stage order, without the finished ones.
public static class RemainingStages
{
    public static IReadOnlyList<EstimateStage> Of(ForecastItem item)
    {
        var finished = item.FinishedKinds.Select(StageOfKind).ToHashSet();

        return item.Estimate
            .Where(entry => EstimateStages.IsKnown(entry.Stage) && !finished.Contains(entry.Stage))
            .GroupBy(entry => entry.Stage)
            .Select(Summed)
            .OrderBy(entry => EstimateStages.PositionOf(entry.Stage))
            .ToList();
    }

    // `design` is planning's former task kind.
    private static string StageOfKind(string kind) => kind == ItemKinds.Design ? ItemKinds.Planning : kind;

    // An estimate output is not checked for a stage given twice.
    private static EstimateStage Summed(IGrouping<string, EstimateStage> entries) => new(entries.Key, entries.Sum(entry => entry.AgentHours), entries.Sum(entry => entry.UserHours));
}
