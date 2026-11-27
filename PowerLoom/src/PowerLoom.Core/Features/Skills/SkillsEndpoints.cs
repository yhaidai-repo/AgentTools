using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using PowerLoom.Contracts;
using PowerLoom.Features.Skills.Models;
using PowerLoom.Infrastructure.Http;
using PowerLoom.Infrastructure.Skills.Models;
using PowerLoom.Persistence;
using Wolverine.Http;

namespace PowerLoom.Features.Skills;

// PowerLoom edits its own skills and the user's (user decisions 2026-10-01 and 2026-11-27); agents use a saved skill
// from their next run.
public static class SkillsEndpoints
{
    [WolverinePut("/api/skills/{name}")]
    public static async Task<Results<Ok<SavedSkill>, ProblemHttpResult>> Save(string name, SaveSkillRequest request, SkillEditing editing, CancellationToken cancellation)
    {
        var saved = await editing.SaveAsync(name, request.Content, request.Hash, cancellation);

        return saved.Ok ? TypedResults.Ok(new SavedSkill(name, saved.Value, null)) : saved.Problem.ToProblemResult();
    }

    [WolverinePost("/api/skills")]
    public static async Task<Results<Ok<SavedSkill>, ProblemHttpResult>> Create(CreateSkillRequest request, SkillEditing editing, CancellationToken cancellation)
    {
        var created = await editing.CreateAsync(request.Name, request.Content, request.InUserFolder, cancellation);

        return created.Ok ? TypedResults.Ok(new SavedSkill(request.Name, true, null)) : created.Problem.ToProblemResult();
    }

    // A .zip, a skill's folder or its loose files; each file's name carries its path inside the upload.
    [WolverinePost("/api/skills/upload")]
    public static async Task<Results<Ok<UploadedSkills>, ProblemHttpResult>> Upload(IFormFileCollection files, [FromForm] bool? replace, SkillUploading uploading, CancellationToken cancellation)
    {
        var uploaded = await uploading.UploadAsync(await ReadUploadAsync(files, cancellation), replace == true, cancellation);

        return uploaded.Ok ? TypedResults.Ok(uploaded.Value) : uploaded.Problem.ToProblemResult();
    }

    [WolverinePost("/api/skills/{name}/remove")]
    public static async Task<Results<Ok<RemovedSkill>, ProblemHttpResult>> Remove(string name, RemoveSkillRequest request, SkillEditing editing, CancellationToken cancellation)
    {
        var removed = await editing.RemoveAsync(name, request.Hash, cancellation);

        return removed.Ok ? TypedResults.Ok(removed.Value) : removed.Problem.ToProblemResult();
    }

    // A restore is a save of the old content, so the version it replaces becomes a revision too.
    [WolverinePost("/api/skills/{name}/revisions/{id}/restore")]
    public static async Task<Results<Ok<SavedSkill>, ProblemHttpResult>> Restore(string name, int id, RestoreRequest request, SkillEditing editing, PowerLoomDbContext db, CancellationToken cancellation)
    {
        var revision = await db.SkillRevisions.AsNoTracking().SingleOrDefaultAsync(row => row.Id == id && row.Name == name, cancellation);

        if (revision is null)
            return Problem.NotFound("Unknown version.").ToProblemResult();

        var saved = await editing.SaveAsync(name, revision.Content, request.Hash, cancellation);

        return saved.Ok ? TypedResults.Ok(new SavedSkill(name, saved.Value, revision.CreatedAt)) : saved.Problem.ToProblemResult();
    }

    private static async Task<List<SkillPackageFile>> ReadUploadAsync(IFormFileCollection files, CancellationToken cancellation)
    {
        var upload = new List<SkillPackageFile>();

        foreach (var file in files)
        {
            using var stream = new MemoryStream();

            await file.CopyToAsync(stream, cancellation);
            upload.Add(new SkillPackageFile(file.FileName, stream.ToArray()));
        }

        return upload;
    }
}
