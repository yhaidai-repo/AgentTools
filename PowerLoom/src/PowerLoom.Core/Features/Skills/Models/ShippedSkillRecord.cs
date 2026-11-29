namespace PowerLoom.Features.Skills.Models;

// How a start last applied one shipped skill: the shipped text's hash, when, and the revision keeping the edited text it
// replaced (null when the folder already had the shipped text). Read by core's loadShippedSkill for the skill's page.
// `FromGit`: the image shipped the commit's own skills from git (SkillFiles.ShipsFromGit); false in records an image built
// from the skills folder wrote, whose hash may be an edit's.
public sealed record ShippedSkillRecord(string Hash, DateTime AppliedAt, int? ReplacedRevisionId, bool FromGit = false);
