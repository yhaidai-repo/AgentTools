namespace PowerLoom.Persistence.Entities;

// A work item a pull request's comments name that was looked up in Azure DevOps and refused, so it isn't fetched at every check.
public partial class PrRefusedWorkItem
{
    public int PrId { get; set; }

    public int WorkItemId { get; set; }

    // Refused however a comment names it (missing, another type or project); false: only for not being under the PR's PBI.
    public bool IsAnyMention { get; set; }

    public virtual PullRequest Pr { get; set; } = null!;
}
