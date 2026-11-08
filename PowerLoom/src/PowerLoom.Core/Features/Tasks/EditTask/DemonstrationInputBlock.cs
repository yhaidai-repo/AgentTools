using System.Text.RegularExpressions;

namespace PowerLoom.Features.Tasks.EditTask;

// A demonstration task's inputs live in a ```demonstration block of its text (the New task form adds it). An edit that
// leaves the block out keeps the current one; without it the task could never run again.
public static partial class DemonstrationInputBlock
{
    [GeneratedRegex(@"```demonstration\s*\n[\s\S]*?\n```")]
    private static partial Regex Block();

    public static string KeepIn(string description, string? currentBody)
    {
        if (Block().IsMatch(description))
            return description;

        var current = Block().Match(currentBody ?? "");

        return current.Success ? $"{description}\n\n{current.Value}" : description;
    }
}
