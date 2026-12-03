namespace PowerLoom.Features.Repos.Models;

// A repo's test-case folder key as saved; null when its cases go under its name.
public sealed record RepoTestCasesFolder(string Id, string Name, string? Folder);
