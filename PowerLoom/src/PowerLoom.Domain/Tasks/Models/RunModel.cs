namespace PowerLoom.Domain.Tasks.Models;

// The model a person chose for one task's runs, stored on the task as `data.runModel`: `Model` a catalog model (the catalog and
// its providers live in AgentConfig, which the runner checks again at the start), `Effort` low to max or null for the agent's own.
// It sits beside `data.runConfig`, not in it: a flow's claim rewrites runConfig from the node and would erase it.
public sealed record RunModel(string Model, string? Effort = null);
