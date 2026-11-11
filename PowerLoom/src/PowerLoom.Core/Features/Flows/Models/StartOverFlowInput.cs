namespace PowerLoom.Features.Flows.Models;

// Start the execution over in `Vault`: a new execution on the same target and the flow as it is now. A running execution is
// cancelled first, which the caller confirms with `CancelRunning`.
public sealed record StartOverFlowInput(string Vault, bool CancelRunning = false);
