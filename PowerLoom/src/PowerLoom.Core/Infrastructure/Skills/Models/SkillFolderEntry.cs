namespace PowerLoom.Infrastructure.Skills.Models;

// One folder of the user's skills root, relative to it ("." is the root itself); a disabled one isn't searched.
public sealed record SkillFolderEntry(string Path, bool Enabled);
