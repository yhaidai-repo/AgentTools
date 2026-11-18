namespace PowerLoom.Features.Agents.ToolCalls;

// What a run's tool call record keeps: names and outcomes, no inputs, and error text short enough to stay a label.
public static class RunToolCallRules
{
    public const int MaxErrorChars = 300;

    // A run past its tool call limit has far fewer; the bound only keeps one request from growing without end.
    public const int MaxCallsPerRun = 5000;

    public const int MaxToolNameChars = 200;
}
