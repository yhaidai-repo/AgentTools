namespace PowerLoom.Features.Skills.Models;

// A new skill: its folder name and its SKILL.md. PowerLoom's own folder (user decision 2026-10-23: created with a new
// agent), or the user's upload folder when `InUserFolder` (the Skills tab, user decision 2026-11-27).
public sealed record CreateSkillRequest(string Name, string Content, bool InUserFolder = false);
