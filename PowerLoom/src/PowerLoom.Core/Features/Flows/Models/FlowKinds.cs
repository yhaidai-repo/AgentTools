namespace PowerLoom.Features.Flows.Models;

// The kind of a flow (FlowDefinitionInput.Kind), as packages/core spells it. Fixed: the edges are the order of the nodes; a definition
// without a kind is fixed, as is every flow and execution saved before kinds. Orchestrated: the edges are what the one entry node may call, directly or through worker edges, and the order the work is meant to go in.
public static class FlowKinds
{
    public const string Fixed = "fixed";

    public const string Orchestrated = "orchestrated";
}
