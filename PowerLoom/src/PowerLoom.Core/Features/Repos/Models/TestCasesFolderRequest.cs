namespace PowerLoom.Features.Repos.Models;

// The folder a repo's test cases go in (`test-cases/<folder>/`); null or blank clears it, so the repo's name is used.
public sealed record TestCasesFolderRequest(string? Folder);
