namespace PowerLoom.Domain.Pbis.Models;

// A work branch set by hand: the item's new and earlier branch, and the items under it that shared the earlier one and moved with it.
public sealed record SavedWorkBranch(int AdoId, string Branch, string? PreviousBranch, IReadOnlyList<int> MovedChildren);
