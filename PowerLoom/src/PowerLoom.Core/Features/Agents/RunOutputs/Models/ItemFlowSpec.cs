using System.Text.Json;

namespace PowerLoom.Features.Agents.RunOutputs.Models;

// How an agent task is placed in a flow execution (the runner's placementOf, whose database part PowerLoom decides under the node's
// lock): `Joins` false pins a task to the node's agent; else the node's open task is joined by this hand-off, a closed one is
// replaced by a pinned task, and none makes the node's own task, which waits for the other required predecessors' tasks
// (`PredecessorKeys`) and for the review the sender handed to a person when `ApprovalFromTaskId` is set. `NodeData` is what the node's
// own task carries, `NotNodeData` what any other placement carries.
public sealed record ItemFlowSpec(bool Joins, string NodeKey, List<string> PredecessorKeys, string? ApprovalFromTaskId, string NodeAssignee, JsonElement NodeData, JsonElement NotNodeData);
