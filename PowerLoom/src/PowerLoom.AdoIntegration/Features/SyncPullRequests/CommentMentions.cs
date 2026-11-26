using PowerLoom.AdoIntegration.Common.Extensions;
using PowerLoom.AdoIntegration.Features.SyncPullRequests.Models;
using PowerLoom.AdoIntegration.Settings;
using System.Text.RegularExpressions;

namespace PowerLoom.AdoIntegration.Features.SyncPullRequests;

// The work items a comment names, in the link forms BugReferences reads. A link into another organization or project names none.
public static partial class CommentMentions
{
    public static IReadOnlyList<WorkItemMention> In(string text, AdoSettings ado)
    {
        var linked = Link().Matches(text).Where(match => IsOfProject(match.Groups["root"].Value, ado));
        var mentioned = Markup().Matches(text);
        var explicitIds = linked.Concat(mentioned).Select(match => match.Groups["id"].Value.ToWorkItemId()).OfType<int>().ToHashSet();
        var bare = BugReferences.IdsIn(Link().Replace(text, " ")).Where(id => !explicitIds.Contains(id));

        return explicitIds.Select(id => new WorkItemMention(id, true)).Concat(bare.Select(id => new WorkItemMention(id, false))).ToList();
    }

    // The link's part before `/_workitems`: the organization, with or without the project.
    private static bool IsOfProject(string root, AdoSettings ado)
    {
        var organization = Uri.UnescapeDataString(ado.OrgUrl).TrimEnd('/');
        var linked = Uri.UnescapeDataString(root).TrimEnd('/');

        return string.Equals(linked, organization, StringComparison.OrdinalIgnoreCase)
            || string.Equals(linked, $"{organization}/{ado.Project}", StringComparison.OrdinalIgnoreCase);
    }

    [GeneratedRegex(@"(?<root>https?://[^\s<>""'\[\]]*?)/_workitems/edit/(?<id>\d+)(?!\w)", RegexOptions.IgnoreCase)]
    private static partial Regex Link();

    [GeneratedRegex(@"<a\b[^>]*\bdata-vss-mention=[^>]*>\s*#(?<id>\d+)\s*</a>", RegexOptions.IgnoreCase)]
    private static partial Regex Markup();
}
