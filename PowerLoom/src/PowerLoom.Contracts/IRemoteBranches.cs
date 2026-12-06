namespace PowerLoom.Contracts;

// Whether a base branch a person gives for a PBI (pbi.saveBranch, pbi.update, a base-branch answer) is on the remote of the PBI's repos
// (KI-024): a missing one is refused or asked again before it is stored. The ADO integration asks Azure DevOps.
public interface IRemoteBranches
{
    // Why `branch` can't be the PBI's base: an Azure DevOps repo of the PBI (or of the top of its parents, whose base a child item uses) doesn't have it. Null when every
    // repo that can be asked has it, or none can be asked (no ADO settings, a GitHub or local repo, ADO unreachable or slow): the runner
    // checks again before a run and refuses a base the remote doesn't have.
    Task<string?> MissingAsync(int adoId, string branch, CancellationToken cancellation);
}
