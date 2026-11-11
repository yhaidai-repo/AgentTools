namespace PowerLoom.Domain.Tasks.Models;

// What a run may create and what must be approved, stored on the task as `data.runConfig` (PowerLoom Flow, I2): `Approval`
// ask or auto, `CreateTasks` the task types the run may create, replacing its agent's own `canAssign` (null: the agent's
// own), `MustHandOff` the task types the run must hand off to itself (a flow node's required calls; none when null). Any
// caller can set it: the flow engine, task_create. A field left null takes the default (packages/core runConfig.ts reads it).
// `Loop` is set for a task of a flow's loop only (RunConfigLoop).
public sealed record RunConfig(string? Approval = null, List<string>? CreateTasks = null, List<string>? MustHandOff = null, RunConfigLoop? Loop = null);
