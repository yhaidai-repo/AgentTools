using PowerLoom.Features.Status;
using PowerLoom.Features.Status.Models;
using PowerLoom.Features.Updates.Models;

namespace PowerLoom.Features.Updates;

// The dashboard's line for the edits a deploy replaced, until the user dismisses them: a plain redeploy has no update
// popup to say it.
public static class ReplacedEditsAttention
{
    public static IEnumerable<Attention> Of(IReadOnlyList<ReplacedEdit> replaced)
    {
        if (replaced.Count == 0)
            yield break;

        var edits = string.Join(", ", replaced.Select(edit => $"{edit.Label} ({edit.Kept})"));
        var links = replaced.GroupBy(edit => edit.Href).Select(group => new AttentionLink(group.First().Label, group.Key)).ToList();

        yield return new Attention(AttentionRules.ReplacedEditsComponent, StateLevel.Degraded, $"PowerLoom replaced your edit of: {edits}.", links);
    }
}
