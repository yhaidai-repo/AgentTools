namespace PowerLoom.Infrastructure.Skills.Models;

// One skill of an upload: its folder name, its SKILL.md and every other file under its folder.
public sealed record SkillPackage(string Name, string Content, IReadOnlyList<SkillPackageFile> SupportingFiles);
