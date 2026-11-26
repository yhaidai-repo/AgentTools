namespace PowerLoom.AdoIntegration.Features.SyncPullRequests.Models;

// A work item a comment's text names. Explicit: by a link into the vault's Azure DevOps project or by ADO's mention markup; a bare `#12`
// is not, as it may be a step number or a colour.
public sealed record WorkItemMention(int WorkItemId, bool IsExplicit);
