namespace PowerLoom.Features.Flows.Models;

// Where the flow's group sits on the Flow app's workspace canvas; not part of the definition.
public sealed record MoveFlowInput(FlowPosition Position);
