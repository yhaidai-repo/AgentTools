namespace PowerLoom.Infrastructure.AgentConfig.Models;

// A system agent whose own edit of code-owned fields (`Edited`: prompt, skills, ...) the shipped values replaced at `At`.
public sealed record AgentReplacement(string Id, string Label, DateTime At, IReadOnlyList<string> Edited);
