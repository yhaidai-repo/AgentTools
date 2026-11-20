using System.Text.Json;
using PowerLoom.Contracts;
using PowerLoom.Features.Agents.RunOutputs.Models;

namespace PowerLoom.Features.Agents.RunOutputs;

// The approval of a build of an unpushed branch counts only when a person closes the human task the access-requests endpoint wrote:
// a run's outputs never write such an item (open, closed or auto-answered), so an agent cannot mint or forge the approval.
public static class UnpushedBuildApprovals
{
    private const string Kind = "localStack";
    private const string ResourcePrefix = "build of unpushed";

    public static Problem? ProblemOf(IEnumerable<ItemSpec> items)
    {
        var forged = items.FirstOrDefault(item => IsApproval(item.Data));

        return forged is null ? null : Problem.Invalid($"The item \"{forged.Title}\" asks for the approval of a build of an unpushed branch: only the access-requests endpoint writes it, and only a person closes it.");
    }

    public static bool IsApproval(JsonElement data)
    {
        if (data.ValueKind != JsonValueKind.Object || !data.TryGetProperty("accessRequest", out var request) || request.ValueKind != JsonValueKind.Object)
            return false;

        return StringOf(request, "kind") == Kind && StringOf(request, "resource").TrimStart().StartsWith(ResourcePrefix, StringComparison.OrdinalIgnoreCase);
    }

    private static string StringOf(JsonElement parent, string name)
    {
        return parent.TryGetProperty(name, out var value) && value.ValueKind == JsonValueKind.String ? value.GetString()! : "";
    }
}
