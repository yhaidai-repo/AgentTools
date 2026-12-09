namespace PowerLoom.Features.Flows.Models;

// Cancel one execution of the vault; an id of another vault is refused like one that doesn't exist.
public sealed record CancelFlowExecutionInput(string Vault);
