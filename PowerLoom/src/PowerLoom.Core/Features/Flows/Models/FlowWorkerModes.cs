namespace PowerLoom.Features.Flows.Models;

// How an edge of an orchestrated flow lets the entry node call its worker (FlowEdgeInput.Mode), as packages/core spells it: in a live
// agent session (the default when left out) or through a task the worker runs while the entry node coordinates.
public static class FlowWorkerModes
{
    public const string Live = "live";

    public const string Task = "task";
}
