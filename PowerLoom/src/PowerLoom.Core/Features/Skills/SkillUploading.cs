using PowerLoom.Contracts;
using PowerLoom.Features.Skills.Models;
using PowerLoom.Infrastructure.Skills;
using PowerLoom.Infrastructure.Skills.Models;
using PowerLoom.Persistence;

namespace PowerLoom.Features.Skills;

// Uploaded skills go to the upload folder Settings → Agents names (user decision 2026-11-27). A name another folder has
// is refused (one would hide the other); one the upload folder has is replaced only when asked, its SKILL.md kept as a
// revision and its folder moved to the trash.
public sealed class SkillUploading(PowerLoomDbContext db, SkillFiles files, SkillFolders folders)
{
    public async Task<Outcome<UploadedSkills>> UploadAsync(IReadOnlyList<SkillPackageFile> upload, bool replace, CancellationToken cancellation)
    {
        var target = await folders.UploadFolderAsync(cancellation);

        if (target is null)
            return Outcome<UploadedSkills>.Failure(Problem.Invalid("This install has no skills folder of yours (SKILLS_PATH in .env)."));

        var packages = SkillPackages.Read(upload);

        if (!packages.Ok)
            return Outcome<UploadedSkills>.Failure(packages.Problem);

        var problem = await ClashProblemAsync(packages.Value, target, replace, cancellation);

        if (problem is not null)
            return Outcome<UploadedSkills>.Failure(Problem.Invalid(problem));

        foreach (var package in packages.Value)
            await WriteAsync(target, package, cancellation);

        return Outcome<UploadedSkills>.Success(new UploadedSkills(packages.Value.Select(package => package.Name).ToList(), target));
    }

    private async Task<string?> ClashProblemAsync(IReadOnlyList<SkillPackage> packages, string target, bool replace, CancellationToken cancellation)
    {
        foreach (var package in packages)
        {
            var problem = ClashProblem(await files.ReadAsync(package.Name, cancellation), target, replace);

            if (problem is not null)
                return problem;
        }

        return null;
    }

    private static string? ClashProblem(SkillFile? existing, string target, bool replace)
    {
        if (existing is null)
            return null;

        if (existing.Folder != target)
            return $"A skill named {existing.Name} is in {existing.Folder}; rename the upload's folder.";

        return replace ? null : $"{existing.Name} exists already; tick Replace to overwrite it (the old version goes to the trash).";
    }

    private async Task WriteAsync(string target, SkillPackage package, CancellationToken cancellation)
    {
        var existing = await files.ReadAsync(package.Name, cancellation);

        if (existing is not null)
            await SkillRevisionLog.KeepAsync(db, existing, cancellation);

        await files.WritePackageAsync(target, package, cancellation);
    }
}
