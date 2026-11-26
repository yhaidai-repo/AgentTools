using System;

namespace PowerLoom.Persistence.Entities;

// A work item a pull request comment links (the sync records it): the review's fix task takes it with the open comments.
public partial class PrCommentWorkItem
{
    public int PrId { get; set; }

    public int ThreadId { get; set; }

    public int CommentId { get; set; }

    public int WorkItemId { get; set; }

    // The pull request's parent PBI when the comment was synced.
    public int PbiId { get; set; }

    // The sync stored the work item because of this comment and Azure DevOps gave it no parent PowerLoom has: it stays under PbiId.
    public bool GivesParent { get; set; }

    public DateTime CreatedAt { get; set; }

    public virtual PullRequest Pr { get; set; } = null!;

    public virtual WorkItem WorkItem { get; set; } = null!;

    public virtual WorkItem Pbi { get; set; } = null!;
}
