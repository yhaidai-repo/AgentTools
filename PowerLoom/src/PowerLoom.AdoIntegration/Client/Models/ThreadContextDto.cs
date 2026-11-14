namespace PowerLoom.AdoIntegration.Client.Models;

// Where a comment thread sits in a pull request, as ADO's threads API gives it: the file, and the start of its range in the new (right) or old (left) side.
internal sealed record ThreadContextDto(string? FilePath, FilePositionDto? RightFileStart, FilePositionDto? LeftFileStart);
