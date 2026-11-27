using PowerLoom.Infrastructure.Skills.Models;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;

namespace PowerLoom.Features.Skills;

// Keeps a SKILL.md's text before a save, an upload or a removal replaces it, to restore from the skill's page.
public static class SkillRevisionLog
{
    public static async Task<SkillRevision> KeepAsync(PowerLoomDbContext db, SkillFile current, CancellationToken cancellation)
    {
        var revision = new SkillRevision { Name = current.Name, Folder = current.Folder, Content = current.Content };

        db.SkillRevisions.Add(revision);
        await db.SaveChangesAsync(cancellation);

        return revision;
    }
}
