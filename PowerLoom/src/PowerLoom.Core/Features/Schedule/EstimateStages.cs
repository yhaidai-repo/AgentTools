namespace PowerLoom.Features.Schedule;

// The stages an estimate gives hours for, in the order work goes through them (core ESTIMATE_STAGES).
public static class EstimateStages
{
    public const string Implement = "implement";

    public static readonly IReadOnlyList<string> InOrder = ["refinement", "research", "planning", Implement, "test", "review", "docs", "demonstration"];

    public static bool IsKnown(string stage) => InOrder.Contains(stage);

    public static int PositionOf(string stage) => InOrder.TakeWhile(known => known != stage).Count();
}
