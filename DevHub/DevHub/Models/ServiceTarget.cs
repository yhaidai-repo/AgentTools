using DevSecrets.DevHub.Stacks;

namespace DevSecrets.DevHub.Models;

// A service a call may act on: its project's running stack, the manifest and what the stack should run.
public sealed record ServiceTarget(ProjectStack Stack, StackManifest Manifest, DesiredStack Desired, string Service);
