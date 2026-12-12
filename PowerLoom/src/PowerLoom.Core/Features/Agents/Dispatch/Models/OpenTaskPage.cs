using PowerLoom.Persistence.Entities;

namespace PowerLoom.Features.Agents.Dispatch.Models;

// One page of an agent's open tasks in dispatch order, with the key of its last task (null for an empty page).
public sealed record OpenTaskPage(List<LocalItem> Tasks, OpenTaskKey? Last);
