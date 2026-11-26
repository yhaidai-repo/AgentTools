using DevHub.AppHost.Hosting;
using DevHub.AppHost.Manifest;
using DevHub.AppHost.Values;

var builder = DistributedApplication.CreateBuilder(ManifestLocation.WithValidateValue(args));

var loaded = ManifestLoader.Load(
    ManifestLocation.Manifest(builder.Configuration),
    ManifestLocation.Environment(builder.Configuration),
    ManifestLocation.RepoOverrides(builder.Configuration));

// --validate: read and check the manifest and map.json, print what would run and stop.
if (ManifestLocation.ValidateOnly(builder.Configuration))
{
    Console.WriteLine(ManifestSummary.Describe(loaded));

    return;
}

var valuesFolder = ManifestLocation.ValuesFolder(builder.Configuration) ?? Path.Combine(loaded.Directory, "values");

builder.AddManifest(
    loaded,
    new ValuesFiles(valuesFolder),
    ResourceConfigs.Load(ManifestLocation.ResourceConfig(builder.Configuration)),
    ManifestLocation.ToolFolder(builder.Configuration, builder.AppHostDirectory));

builder.Build().Run();
