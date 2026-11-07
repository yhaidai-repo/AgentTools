namespace PowerLoom.Domain.Tasks.Models;

// What a run may create and what must be approved, stored on the task as `data.runConfig` (PowerLoom Flow, I2): `Approval`
// ask or auto, `CreateTasks` the task types the run may create (null: its agent's own), `NextStep` agent or flow. Any
// caller can set it: the flow engine, task_create. A field left null takes the default (packages/core runConfig.ts reads it).
public sealed record RunConfig(string? Approval = null, List<string>? CreateTasks = null, string? NextStep = null);
