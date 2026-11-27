namespace PowerLoom.Features.Skills.Models;

// The skills an upload wrote, and the folder they went to.
public sealed record UploadedSkills(List<string> Names, string Folder);
