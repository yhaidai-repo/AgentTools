using PowerLoom.AdoIntegration.Features.SyncPullRequests.Models;

namespace PowerLoom.AdoIntegration.Common.Extensions;

public static class CommentReferenceExtensions
{
    public static List<int> WorkItemIds(this IEnumerable<CommentReference> references) => references.Select(reference => reference.WorkItemId).Distinct().ToList();
}
