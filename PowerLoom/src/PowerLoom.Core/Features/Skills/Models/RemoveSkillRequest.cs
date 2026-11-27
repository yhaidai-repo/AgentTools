namespace PowerLoom.Features.Skills.Models;

// `Hash` is the SKILL.md the caller read; a skill that changed since is not removed.
public sealed record RemoveSkillRequest(string Hash);
