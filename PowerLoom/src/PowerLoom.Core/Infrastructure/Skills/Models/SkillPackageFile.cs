namespace PowerLoom.Infrastructure.Skills.Models;

// One file of a skill or an upload: its path relative to the skill's folder (or the upload's root), "/" separated.
public sealed record SkillPackageFile(string Path, byte[] Bytes);
