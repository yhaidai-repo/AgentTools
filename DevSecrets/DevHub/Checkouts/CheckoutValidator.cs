using DevSecrets.DevHub.Models;
using DevSecrets.DevHub.Stacks;

namespace DevSecrets.DevHub.Checkouts;

// The checkouts a start request names, as map.json repo key to real folder, or why one is refused.
public sealed class CheckoutValidator(CheckoutInspector inspector, ReposRoots roots)
{
    public async Task<HubResult<Dictionary<string, string>>> ValidateAsync(ProjectStack stack, StartStackRequest request, CancellationToken cancellationToken)
    {
        var accepted = new Dictionary<string, string>();

        if (request.Checkouts is null || request.Checkouts.Count == 0)
            return HubResult<Dictionary<string, string>>.Ok(accepted);

        if (string.IsNullOrEmpty(request.Branch))
            return HubResult<Dictionary<string, string>>.From(HubResult.Invalid("Checkouts need the branch they are on: pass branch."));

        using var pending = request.Checkouts.AsEnumerable().GetEnumerator();
        HubResult? refusal = null;

        while (refusal is null && pending.MoveNext())
            refusal = await AcceptAsync(stack, request, pending.Current, accepted, cancellationToken);

        return refusal is null
            ? HubResult<Dictionary<string, string>>.Ok(accepted)
            : HubResult<Dictionary<string, string>>.From(refusal);
    }

    // The repo is named as for an import: its map.json key or its folder name.
    private async Task<HubResult?> AcceptAsync(
        ProjectStack stack,
        StartStackRequest request,
        KeyValuePair<string, string> checkout,
        Dictionary<string, string> accepted,
        CancellationToken cancellationToken
    )
    {
        var repo = stack.Repos.FindCheckout(checkout.Key);

        if (repo is null)
            return HubResult.Invalid($"No checkout of {checkout.Key} in map.json repos.");

        if (accepted.ContainsKey(repo.Key) || IsImported(stack, request, repo.Key))
            return HubResult.Invalid($"{repo.Key} is named twice in checkouts and sources: a repo is built from one folder.");

        var inspected = await inspector.InspectAsync(checkout.Value ?? "", roots.RuleFor(stack, repo, request.Branch!), cancellationToken);

        if (!inspected.IsSuccess)
            return inspected.ToResult();

        accepted[repo.Key] = inspected.Value!.Path;

        return null;
    }

    private static bool IsImported(ProjectStack stack, StartStackRequest request, string repoKey) =>
        request.Sources?.Any(source => stack.Repos.FindCheckout(source.Repo)?.Key == repoKey) == true;
}
