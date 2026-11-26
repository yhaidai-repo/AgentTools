using System.Text.Json;

namespace PowerLoom.Features.Flows.Models;

// What the tasks a flow makes for itself take from the execution's target task: its repos (a task without a PBI is read through its own
// data.repos) and the model its person chose for it (data.runModel), so a step made for the target runs on it too; null for none.
public sealed record TargetCarry(IReadOnlyList<string> Repos, JsonElement? RunModel);
