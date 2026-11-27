namespace DevSecrets.DevHub.Models;

// A repo's commit the stack builds from instead of a host checkout: one POST /repos/import brought it to this PC first.
public sealed record StackSource(string Repo, string Sha);
