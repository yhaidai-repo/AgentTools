using System.IO.Compression;
using System.Text;
using PowerLoom.Contracts;
using PowerLoom.Infrastructure.Skills.Models;

namespace PowerLoom.Infrastructure.Skills;

// An upload as skills (user decision 2026-11-27: a .zip, a folder or loose files from the Skills tab): every folder with
// a SKILL.md is one skill, its other files go with it. Nothing is written here; a path that would leave its skill's
// folder, a link, a file type agents don't read or an upload over the limits refuses the whole upload.
public static class SkillPackages
{
    private const int MaxFiles = 300;
    private const long MaxFileBytes = 5L * 1024 * 1024;
    private const long MaxTotalBytes = 20L * 1024 * 1024;

    // Unix file type bits in a zip entry's external attributes: a symbolic link.
    private const int UnixTypeMask = 0xF000;
    private const int UnixSymlink = 0xA000;

    private static readonly HashSet<string> AllowedExtensions = new(StringComparer.OrdinalIgnoreCase)
    {
        ".md", ".txt", ".json", ".yaml", ".yml", ".toml", ".csv", ".xml", ".html", ".css",
        ".py", ".sh", ".ps1", ".psm1", ".js", ".mjs", ".cjs", ".ts", ".cs", ".sql",
        ".png", ".jpg", ".jpeg", ".gif", ".svg", ".webp", ".pdf",
    };

    // Files operating systems add to folders and zips; dropped, never stored.
    private static readonly string[] Clutter = ["__MACOSX/", ".DS_Store", "Thumbs.db", "desktop.ini"];

    public static Outcome<IReadOnlyList<SkillPackage>> Read(IReadOnlyList<SkillPackageFile> upload)
    {
        var expanded = Expand(upload);

        if (!expanded.Ok)
            return Outcome<IReadOnlyList<SkillPackage>>.Failure(expanded.Problem!);

        var files = expanded.Value!.Where(file => !IsClutter(file.Path)).ToList();
        var problem = LimitsProblem(files) ?? DuplicateProblem(files) ?? files.Select(file => PathProblem(file.Path)).FirstOrDefault(found => found is not null);

        return problem is null ? Group(files) : Outcome<IReadOnlyList<SkillPackage>>.Failure(Problem.Invalid(problem));
    }

    // One .zip is opened; anything else is taken as the files themselves.
    private static Outcome<IReadOnlyList<SkillPackageFile>> Expand(IReadOnlyList<SkillPackageFile> upload)
    {
        var normalized = upload.Select(file => file with { Path = Normalize(file.Path) }).ToList();
        var isZip = normalized.Count == 1 && normalized[0].Path.EndsWith(".zip", StringComparison.OrdinalIgnoreCase);

        return isZip ? Unzip(normalized[0].Bytes) : Outcome<IReadOnlyList<SkillPackageFile>>.Success(normalized);
    }

    private static Outcome<IReadOnlyList<SkillPackageFile>> Unzip(byte[] bytes)
    {
        try
        {
            using var archive = new ZipArchive(new MemoryStream(bytes), ZipArchiveMode.Read);

            return ReadEntries(archive.Entries.Where(entry => !entry.FullName.EndsWith('/')).ToList());
        }
        catch (InvalidDataException)
        {
            return Outcome<IReadOnlyList<SkillPackageFile>>.Failure(Problem.Invalid("That .zip can't be opened."));
        }
    }

    // Sizes are checked before an entry is read, so a zip that unpacks to far more than it weighs is refused unread.
    private static Outcome<IReadOnlyList<SkillPackageFile>> ReadEntries(IReadOnlyList<ZipArchiveEntry> entries)
    {
        var problem = EntriesProblem(entries);

        if (problem is not null)
            return Outcome<IReadOnlyList<SkillPackageFile>>.Failure(Problem.Invalid(problem));

        return Outcome<IReadOnlyList<SkillPackageFile>>.Success(entries.Select(ReadEntry).ToList());
    }

    private static string? EntriesProblem(IReadOnlyList<ZipArchiveEntry> entries)
    {
        if (entries.Count > MaxFiles)
            return $"The .zip has {entries.Count} files; at most {MaxFiles}.";

        if (entries.Sum(entry => entry.Length) > MaxTotalBytes)
            return "The .zip unpacks to more than 20 MB.";

        var link = entries.FirstOrDefault(IsSymlink);

        return link is null ? null : $"{link.FullName} is a link; upload the file itself.";
    }

    private static bool IsSymlink(ZipArchiveEntry entry) => ((entry.ExternalAttributes >> 16) & UnixTypeMask) == UnixSymlink;

    private static SkillPackageFile ReadEntry(ZipArchiveEntry entry)
    {
        using var stream = entry.Open();
        using var copy = new MemoryStream();

        stream.CopyTo(copy);

        return new SkillPackageFile(Normalize(entry.FullName), copy.ToArray());
    }

    private static string? LimitsProblem(IReadOnlyList<SkillPackageFile> files)
    {
        if (files.Count == 0)
            return "Choose a .zip, a skill's folder or its files.";

        if (files.Count > MaxFiles)
            return $"The upload has {files.Count} files; at most {MaxFiles}.";

        var large = files.FirstOrDefault(file => file.Bytes.LongLength > MaxFileBytes);

        if (large is not null)
            return $"{large.Path} is over 5 MB.";

        return files.Sum(file => file.Bytes.LongLength) > MaxTotalBytes ? "The upload is over 20 MB." : null;
    }

    private static string? DuplicateProblem(IReadOnlyList<SkillPackageFile> files)
    {
        var duplicate = files.GroupBy(file => file.Path, StringComparer.OrdinalIgnoreCase).FirstOrDefault(group => group.Count() > 1);

        return duplicate is null ? null : $"{duplicate.Key} is in the upload twice.";
    }

    private static string? PathProblem(string path)
    {
        var parts = path.Split('/');
        var isOutside = path.Length == 0 || path.Contains(':') || parts.Any(part => part is "" or "." or "..");

        if (isOutside)
            return $"\"{path}\" isn't a path inside a skill's folder.";

        return AllowedExtensions.Contains(Path.GetExtension(path)) ? null : $"{path}: agents don't read {Path.GetExtension(path)} files; leave it out.";
    }

    // Every folder with a SKILL.md is a skill; a SKILL.md at the upload's root takes its frontmatter's name.
    private static Outcome<IReadOnlyList<SkillPackage>> Group(IReadOnlyList<SkillPackageFile> files)
    {
        var roots = files.Where(file => Path.GetFileName(file.Path) == SkillContent.FileName).Select(file => DirectoryOf(file.Path)).ToList();

        if (roots.Count == 0)
            return Outcome<IReadOnlyList<SkillPackage>>.Failure(Problem.Invalid("The upload has no SKILL.md."));

        var nested = roots.FirstOrDefault(root => roots.Any(other => other != root && IsUnder(root, other)));

        if (nested is not null)
            return Outcome<IReadOnlyList<SkillPackage>>.Failure(Problem.Invalid($"{nested} is a skill inside another skill's folder."));

        var stray = files.FirstOrDefault(file => !roots.Any(root => IsUnder(file.Path, root)));

        if (stray is not null)
            return Outcome<IReadOnlyList<SkillPackage>>.Failure(Problem.Invalid($"{stray.Path} isn't in a folder with a SKILL.md."));

        return Packages(files, roots);
    }

    private static Outcome<IReadOnlyList<SkillPackage>> Packages(IReadOnlyList<SkillPackageFile> files, IReadOnlyList<string> roots)
    {
        var packages = roots.Select(root => PackageOf(files, root)).ToList();
        var problem = packages.Select(PackageProblem).FirstOrDefault(found => found is not null)
            ?? (packages.Select(package => package.Name).Distinct().Count() < packages.Count ? "Two skills in the upload have the same name." : null);

        return problem is null ? Outcome<IReadOnlyList<SkillPackage>>.Success(packages) : Outcome<IReadOnlyList<SkillPackage>>.Failure(Problem.Invalid(problem));
    }

    private static SkillPackage PackageOf(IReadOnlyList<SkillPackageFile> files, string root)
    {
        var prefix = root.Length == 0 ? "" : $"{root}/";
        var inFolder = files.Where(file => IsUnder(file.Path, root)).Select(file => file with { Path = file.Path[prefix.Length..] }).ToList();
        var content = Encoding.UTF8.GetString(inFolder.Single(file => file.Path == SkillContent.FileName).Bytes);
        var name = root.Length == 0 ? SkillContent.Name(content) ?? "" : root.Split('/')[^1];

        return new SkillPackage(name, content, inFolder.Where(file => file.Path != SkillContent.FileName).ToList());
    }

    private static string? PackageProblem(SkillPackage package)
    {
        if (!SkillContent.IsSkillName(package.Name))
            return package.Name.Length == 0 ? "A SKILL.md at the upload's root needs a name: line." : $"\"{package.Name}\" isn't a skill name (lower-case letters, digits and dashes).";

        var problem = SkillContent.Problem(package.Content);

        return problem is null ? null : $"{package.Name}: {problem}";
    }

    private static bool IsUnder(string path, string root) => root.Length == 0 || path.StartsWith($"{root}/", StringComparison.Ordinal);

    private static string DirectoryOf(string path)
    {
        var slash = path.LastIndexOf('/');

        return slash < 0 ? "" : path[..slash];
    }

    private static bool IsClutter(string path) => Clutter.Any(item => item.EndsWith('/') ? path.StartsWith(item, StringComparison.Ordinal) || path.Contains($"/{item}", StringComparison.Ordinal) : Path.GetFileName(path) == item);

    private static string Normalize(string path) => path.Replace('\\', '/').TrimStart('/');
}
