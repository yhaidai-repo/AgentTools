namespace PowerLoom.Features.Updates.Models;

// Update in the popup: the names of the new choices the user ticked. A request with none (or no body) installs only the update.
public sealed record UpdateRequest(IReadOnlyList<string>? Install = null);
