using System.Text.RegularExpressions;

namespace PowerLoom.Features.Tasks.RemoveDependency.Models;

// A hold that lists the items a task waits for: "Waiting for X, Y", "Waiting for you: X" (the Coordinator's goes on after a full
// stop), "Waiting for <agent>: X" and "<reason>: waiting for X". Any other hold (a failure, a limit, a gate's refusal) isn't one,
// even when it names an item: taking an item off must never clear it.
public sealed record WaitHold(string Prefix, IReadOnlyList<string> Ids, string Rest)
{
    private const string ItemList = @"[A-Z]+(?:-\d+)+(?:, [A-Z]+(?:-\d+)+)*";

    private static readonly Regex Shape = new($@"^(?:(?<prefix>Waiting for (?:[^:,]+: )?)(?<ids>{ItemList})(?<rest>\. .+)?|(?<prefix>.+: waiting for )(?<ids>{ItemList}))$");

    public static WaitHold? Of(string reason)
    {
        var match = Shape.Match(reason);

        if (!match.Success)
        {
            return null;
        }

        return new WaitHold(match.Groups["prefix"].Value, match.Groups["ids"].Value.Split(", "), match.Groups["rest"].Value);
    }

    /// <summary>The hold's text without the item; null when it listed no other.</summary>
    public string? Without(string itemId)
    {
        var kept = Ids.Where(id => id != itemId).ToList();

        return kept.Count == 0 ? null : Prefix + string.Join(", ", kept) + Rest;
    }
}
