namespace DevSecrets.DevHub.Models;

// A stack start to carry out. Replaces: the operation of the running stack an owner's restart takes over from; null for
// a fresh start.
public sealed record LaunchPlan(StackManifest Manifest, DesiredStack Desired, IReadOnlyList<ImportedSource> Sources, StackOperation? Replaces);
