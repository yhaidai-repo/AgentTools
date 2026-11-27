using PowerLoom.Contracts;
using PowerLoom.Domain.Tasks;
using PowerLoom.Features.Docs.Facts;
using PowerLoom.Persistence.Entities;

namespace PowerLoom.Features.Tasks.CloseItem;

// A question that asks a person's permission (a flow's worker, a user action's call) is answered or dismissed only by a person on the
// item page: an agent or a chat that closed it would grant itself the permission. As for a fact proposal, the caller says who it acts for
// (FactProposalGuard); the real refusal of chats and agents is `personOnlyRefusal` in the TS command layer.
public static class PermissionApprovalGuard
{
    public static Problem? ProblemOf(LocalItem item, string? actor)
    {
        if (actor == FactProposalGuard.Person || !ItemData.AsksPermission(item.Data))
            return null;

        return Problem.Forbidden($"{item.Id} asks for a person's permission: only a person answers it, on its page.");
    }
}
