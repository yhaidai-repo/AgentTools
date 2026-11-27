namespace PowerLoom.Infrastructure.Skills.Models;

// One skill as the image ships it (Skills:Shipped): its SKILL.md and the files beside it (e.g. a guideline it links).
public sealed record ShippedSkillFile(string Name, string Content, IReadOnlyList<SkillPackageFile> SupportingFiles);
