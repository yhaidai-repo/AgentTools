using Microsoft.Extensions.Options;
using PowerLoom.Infrastructure.Skills.Models;

namespace PowerLoom.Infrastructure.Skills;

// The skills as the agent-runner reads them (the AgentRuntime module's skillFiles): `<folder>/<name>/SKILL.md`.
public sealed class SkillFiles(SkillFolders folders, IOptions<SkillsOptions> options)
{
    private const string FileName = SkillContent.FileName;

    // A removed skill's folder is moved here, inside the folder it was in: agents and Claude Code only look one level
    // down for `<name>/SKILL.md`, so nothing loads it, and it can be moved back.
    public const string TrashFolder = ".trash";

    // The SKILL.md the runner would load, or null when no folder has the skill (or the name isn't a skill name).
    public async Task<SkillFile?> ReadAsync(string name, CancellationToken cancellation)
    {
        if (!SkillContent.IsSkillName(name))
            return null;

        foreach (var folder in await folders.SearchOrderAsync(cancellation))
        {
            var path = Path.Combine(folder, name, FileName);

            if (File.Exists(path))
                return new SkillFile(name, folder, path, await File.ReadAllTextAsync(path, cancellation));
        }

        return null;
    }

    // Every skill the folders offer (a folder with a SKILL.md), as the agents may load them.
    public async Task<IReadOnlySet<string>> NamesAsync(CancellationToken cancellation)
    {
        var searched = await folders.SearchOrderAsync(cancellation);

        return searched.Where(Directory.Exists)
            .SelectMany(folder => Directory.EnumerateDirectories(folder).Where(skill => File.Exists(Path.Combine(skill, FileName))).Select(Path.GetFileName))
            .OfType<string>()
            .ToHashSet();
    }

    public bool IsEditable(string folder) => folders.IsWritable(folder);

    // Rewrites an existing skill's SKILL.md. Returns why it was refused, or null.
    public async Task<string?> WriteAsync(SkillFile file, string content, CancellationToken cancellation)
    {
        var problem = SkillContent.Problem(content);

        if (problem is not null)
            return problem;

        await File.WriteAllTextAsync(file.Path, content, cancellation);

        return null;
    }

    // A shipped skill's text in PowerLoom's own folder, as the start's refresh puts it there; creates a skill new to it.
    public async Task WriteShippedAsync(string name, string content, CancellationToken cancellation)
    {
        var folder = Path.Combine(options.Value.Editable, name);

        Directory.CreateDirectory(folder);
        await File.WriteAllTextAsync(Path.Combine(folder, FileName), content, cancellation);
    }

    // One shipped file beside a skill's SKILL.md (e.g. a guideline it links), in PowerLoom's own folder.
    public async Task WriteShippedFileAsync(string name, SkillPackageFile file, CancellationToken cancellation)
    {
        await WriteFileAsync(Path.Combine(options.Value.Editable, name), file, cancellation);
    }

    // A file beside a skill's SKILL.md in the editable folder, or null when that folder doesn't have it.
    public async Task<byte[]?> ReadOwnFileAsync(string name, string path, CancellationToken cancellation)
    {
        var full = Path.Combine(options.Value.Editable, name, path);

        return File.Exists(full) ? await File.ReadAllBytesAsync(full, cancellation) : null;
    }

    // The editable folder's text of a skill, or null when that folder doesn't have it.
    public async Task<string?> ReadOwnAsync(string name, CancellationToken cancellation)
    {
        var path = Path.Combine(options.Value.Editable, name, FileName);

        return File.Exists(path) ? await File.ReadAllTextAsync(path, cancellation) : null;
    }

    // Takes a skill out of the editable folder, whole; a name that is not a skill name, or a skill it does not have, is left.
    public void RemoveOwn(string name)
    {
        var folder = Path.Combine(options.Value.Editable, name);

        if (SkillContent.IsSkillName(name) && Directory.Exists(folder))
            Directory.Delete(folder, recursive: true);
    }

    // The marker scripts/Deployment.ShippedSkills.ps1 writes beside the skills it exports from git for the image.
    public const string ShippedFromGitMarker = ".shipped-from-git";

    // True when the image ships the commit's own skills (from git) rather than the skills folder as it was at the build.
    public bool ShipsFromGit()
    {
        return options.Value.Shipped.Length > 0 && File.Exists(Path.Combine(options.Value.Shipped, ShippedFromGitMarker));
    }

    // Every skill the image ships (Skills:Shipped), none when it has no shipped folder.
    public async Task<IReadOnlyList<ShippedSkillFile>> ShippedAsync(CancellationToken cancellation)
    {
        if (options.Value.Shipped.Length == 0 || options.Value.Editable.Length == 0 || !Directory.Exists(options.Value.Shipped))
            return [];

        var skills = Directory.EnumerateDirectories(options.Value.Shipped).Where(skill => File.Exists(Path.Combine(skill, FileName)));
        var shipped = await Task.WhenAll(skills.Select(skill => ReadShippedAsync(skill, cancellation)));

        return shipped.OrderBy(skill => skill.Name, StringComparer.Ordinal).ToList();
    }

    // A new skill in a writable folder (PowerLoom's own unless one is given); refused when a folder already has the
    // name, so an existing skill is never shadowed. Returns why it was refused, or null.
    public async Task<string?> CreateAsync(string name, string content, string? folder, CancellationToken cancellation)
    {
        var target = folder ?? options.Value.Editable;
        var problem = await CreateProblemAsync(name, target, cancellation) ?? SkillContent.Problem(content);

        if (problem is not null)
            return problem;

        Directory.CreateDirectory(Path.Combine(target, name));
        await File.WriteAllTextAsync(Path.Combine(target, name, FileName), content, cancellation);

        return null;
    }

    // Writes an uploaded skill into a writable folder; a skill already there moves to the trash first.
    public async Task WritePackageAsync(string folder, SkillPackage package, CancellationToken cancellation)
    {
        var skillFolder = Path.Combine(folder, package.Name);

        if (Directory.Exists(skillFolder))
            MoveToTrash(folder, package.Name);

        Directory.CreateDirectory(skillFolder);
        await File.WriteAllTextAsync(Path.Combine(skillFolder, FileName), package.Content, cancellation);

        foreach (var file in package.SupportingFiles)
            await WriteFileAsync(skillFolder, file, cancellation);
    }

    // Moves a skill's whole folder into its folder's trash; returns where it went.
    public string MoveToTrash(string folder, string name)
    {
        var trash = Path.Combine(folder, TrashFolder);
        var target = Path.Combine(trash, $"{name}-{DateTime.UtcNow:yyyyMMdd-HHmmss}-{Guid.NewGuid().ToString("N")[..6]}");

        Directory.CreateDirectory(trash);
        Directory.Move(Path.Combine(folder, name), target);

        return target;
    }

    private async Task<string?> CreateProblemAsync(string name, string target, CancellationToken cancellation)
    {
        if (!SkillContent.IsSkillName(name))
            return "A skill name is lower-case letters, digits and dashes.";

        if (target.Length == 0 || !folders.IsWritable(target))
            return "PowerLoom can't write that skill folder.";

        return await ReadAsync(name, cancellation) is null ? null : $"A skill named {name} exists already.";
    }

    private static async Task<ShippedSkillFile> ReadShippedAsync(string skillFolder, CancellationToken cancellation)
    {
        var content = await File.ReadAllTextAsync(Path.Combine(skillFolder, FileName), cancellation);
        var supporting = Directory.EnumerateFiles(skillFolder, "*", SearchOption.AllDirectories)
            .Select(path => Path.GetRelativePath(skillFolder, path).Replace('\\', '/'))
            .Where(path => path != FileName)
            .Order(StringComparer.Ordinal);
        var files = new List<SkillPackageFile>();

        foreach (var path in supporting)
            files.Add(new SkillPackageFile(path, await File.ReadAllBytesAsync(Path.Combine(skillFolder, path), cancellation)));

        return new ShippedSkillFile(Path.GetFileName(skillFolder), content, files);
    }

    // The package paths were checked when it was read (SkillPackages), so each stays inside the skill's folder.
    private static async Task WriteFileAsync(string skillFolder, SkillPackageFile file, CancellationToken cancellation)
    {
        var path = Path.Combine(skillFolder, file.Path);

        Directory.CreateDirectory(Path.GetDirectoryName(path)!);
        await File.WriteAllBytesAsync(path, file.Bytes, cancellation);
    }
}
