namespace PowerLoom.AdoIntegration.Client.Models;

// A position in a file of a thread's context: only its line is read.
internal sealed record FilePositionDto(int? Line);
