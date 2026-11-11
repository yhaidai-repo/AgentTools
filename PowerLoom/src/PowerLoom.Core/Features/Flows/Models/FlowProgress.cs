namespace PowerLoom.Features.Flows.Models;

// What an execution's tasks say about it: a step per agent node and the rounds of each loop, read in one pass.
public sealed record FlowProgress(List<FlowStepView> Steps, List<FlowLoopView> Loops);
