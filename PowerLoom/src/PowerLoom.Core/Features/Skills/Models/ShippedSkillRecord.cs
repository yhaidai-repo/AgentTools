namespace PowerLoom.Features.Skills.Models;

// How a start last applied one shipped skill: the shipped text's hash, when, and the revision keeping the edited text it
// replaced (null when the folder already had the shipped text). Read by core's loadShippedSkill for the skill's page.
// `Files`: the hash of each shipped file beside SKILL.md, by its path in the skill's folder; null in records written
// before PowerLoom applied those files. `FromGit`: the image shipped the commit's own skills from git
// (SkillFiles.ShipsFromGit); false in records an image built from the skills folder wrote, whose hashes may be an edit's.
public sealed record ShippedSkillRecord(string Hash, DateTime AppliedAt, int? ReplacedRevisionId, Dictionary<string, string>? Files = null, bool FromGit = false);
