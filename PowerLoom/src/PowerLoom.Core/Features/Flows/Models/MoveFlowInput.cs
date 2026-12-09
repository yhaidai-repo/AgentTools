namespace PowerLoom.Features.Flows.Models;

// Where the flow's group sits on the Flow app's workspace canvas; not part of the definition. The flow must be in the vault.
public sealed record MoveFlowInput(string Vault, FlowPosition Position);
