namespace PowerLoom.Features.Tasks.CreateTask.Models;

// The flow a new task waits for (New task → Create and run) and the agent of that flow's first node, who gets the task.
public sealed record FlowHold(string FlowId, string FlowName, string AgentId)
{
    public string Reason => $"Waits for its flow {FlowName} to start.";
}
