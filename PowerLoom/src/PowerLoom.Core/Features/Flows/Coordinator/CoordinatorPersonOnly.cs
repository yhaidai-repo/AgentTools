using System.Text.Json;
using PowerLoom.Domain.Pbis;
using PowerLoom.Domain.Tasks;
using PowerLoom.Domain.Tasks.Forms;
using PowerLoom.Features.Agents.RunOutputs;
using PowerLoom.Persistence.Entities;

namespace PowerLoom.Features.Flows.Coordinator;

// What no agent can act on, so it stays for a person whatever the flow's mode (user decision 2026-11-26): access or a credential a tool was
// refused for, and a document to attach. The approval of a build of an unpushed branch is a decision, not a credential: the Coordinator
// may give it, and only for its own execution (packages/agents isBuildApproved reads the close's actor). A proposal for a fact, known issue
// or open question is the user's acceptance of knowledge and holds no work; a flow's worker approval is never asked on Auto, and an
// action that needs a person's yes needs it on Auto too. All stay with a person. So does the question for a hot-fix's base branch
// (KI-024): taking a default there builds the work on a guessed release.
public static class CoordinatorPersonOnly
{
    private const string AccessRequestKey = "accessRequest";
    private const string DocumentUrlKey = "url";

    public static string? ReasonOf(LocalItem item)
    {
        if (ItemData.Has(item.Data, ItemData.FactProposalKey))
            return "it proposes a fact, known issue or open question for the vault: only the user accepts knowledge";

        if (ItemData.Has(item.Data, ItemData.WorkerApprovalKey))
            return "it asks a person to approve a flow's worker, which only an Ask flow does: only a person answers it";

        if (ItemData.Has(item.Data, ItemData.ActionApprovalKey))
            return "it asks a person's yes for a call of an action that needs it: only a person answers it";

        if (ItemData.BoolOf(item.Data, ItemData.UserDecidesKey) == true)
        {
            return "it asks for a choice only the user makes, such as behaviour the user sees: only the user answers it";
        }

        if (IsAccessRequest(item))
            return "it asks for access or a credential a tool was refused for: only a person can give it";

        if (AsksBaseBranch(item))
        {
            return "it asks which branch a hot-fix is built from: only a person knows the release it targets";
        }

        return ItemData.StringOf(item.Data, DocumentUrlKey) is null ? null : "it asks for a document only a person can attach";
    }

    private static bool AsksBaseBranch(LocalItem item)
    {
        if (!AnswerForms.Has(item.Data))
        {
            return false;
        }

        var form = AnswerForms.Read(item.Data);

        return form.Ok && form.Value.Fields.Any(field => field.Id == WorkBases.BaseBranchField);
    }

    private static bool IsAccessRequest(LocalItem item)
    {
        if (!ItemData.Has(item.Data, AccessRequestKey))
            return false;

        using var data = JsonDocument.Parse(item.Data!);

        return !UnpushedBuildApprovals.IsApproval(data.RootElement);
    }
}
