using System.Text.Json;

namespace PowerLoom.Features.Tasks.AccessRequests.Models;

// A tool the agent-runner refused for access (user decision 2026-10-13): the human task that asks for the fix (its title, body and
// data, with `data.accessRequest` naming the kind and the resource) and the agent task that waits for it, when it has one.
public sealed record AccessRequestInput(string Vault, int? PbiId, string? AgentTaskId, long? RunId, string Kind, string Resource, string Title, string? Body, JsonElement Data);
