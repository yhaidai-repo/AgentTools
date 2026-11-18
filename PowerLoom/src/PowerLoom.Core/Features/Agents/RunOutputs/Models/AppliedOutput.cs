namespace PowerLoom.Features.Agents.RunOutputs.Models;

public sealed record AppliedOutput(object? Value, IReadOnlyList<string> Lines)
{
    public static AppliedOutput Of(object? value, params string[] lines) => new(value, lines);
}
