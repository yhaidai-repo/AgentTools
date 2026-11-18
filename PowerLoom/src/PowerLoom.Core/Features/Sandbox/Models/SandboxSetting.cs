namespace PowerLoom.Features.Sandbox.Models;

// The stored `sandbox` row of a vault, read by the agent-runner (SandboxSettings); the defaults match the TypeScript
// side's (DEFAULT_PACKAGE_HOSTS).
public sealed class SandboxSetting
{
    // The public registries only (user decision 2026-10-29: NuGet and npm); Deno's std and JSR are in the default too, so a repo with a deno.json restores. The vault's own Azure DevOps feeds are added by the runner.
    public static readonly string[] DefaultPackageHosts = ["api.nuget.org", "registry.npmjs.org", "deno.land", "*.deno.land", "jsr.io", "*.jsr.io"];

    // The hosts the vault's package restores may reach: exact names or `*.domain`.
    public List<string> PackageHosts { get; set; } = [.. DefaultPackageHosts];

    // A name from the sandbox image catalog; empty for the catalog's first image.
    public string Image { get; set; } = "";
}
