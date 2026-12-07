using PowerLoom.Infrastructure.VaultCapture.Models;
using PowerLoom.Persistence.Entities;

namespace PowerLoom.Features.Drafts.Models;

// A draft still in draft/ whose merge tasks (oldest first) have all ended.
public sealed record LeftoverDraft(VaultDraft Draft, string Key, IReadOnlyList<LocalItem> Tasks);
