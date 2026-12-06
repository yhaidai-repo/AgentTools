using DevSecrets.DevHub.Models;
using Microsoft.Extensions.Options;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;

namespace DevSecrets.DevHub.Config;

// The UI's changes to the project's manifest.json (its resources) and map.json. Each change is made on a candidate copy, checked by the scripts
// (Use-DevSecrets.ps1 -Check on the copy, per values file) and written only when it adds no error the files didn't
// already have. Expected refusals are results.
public sealed partial class ConfigEditor(DevSecretsFiles files, ScriptCheck check, IOptions<DevHubOptions> options)
{
    private static readonly string[] Parts = ["url", "key", "user", "connection"];

    // One change at a time: a check takes seconds and works on the files as read at its start.
    private readonly SemaphoreSlim _gate = new(1, 1);

    public Task<HubResult> SaveAppAsync(string name, SaveAppRequest request, CancellationToken cancellationToken) =>
        ChangeAsync((services, map) => AppRefusal(services, map, name, request) ?? Applied(() => SaveApp(services, map, name, request.Fields!)) ?? SavedAppRefusal(services, name), cancellationToken);

    public Task<HubResult> DeleteAppAsync(string name, CancellationToken cancellationToken) =>
        ChangeAsync((services, map) => DeleteAppRefusal(services, map, name) ?? Applied(() => AppChanges.Remove(services, name)), cancellationToken);

    public Task<HubResult> SaveProjectAsync(SaveProjectRequest request, CancellationToken cancellationToken) =>
        ChangeAsync((services, map) => ProjectRefusal(services, map, request) ?? Applied(() => AddProject(services, map, request)), cancellationToken);

    public Task<HubResult> DeleteProjectAsync(string project, CancellationToken cancellationToken) =>
        ChangeAsync((services, map) => DeleteProjectRefusal(services, map, project) ?? Applied(() => RemoveProject(services, map, project)), cancellationToken);

    public Task<HubResult> SaveSettingAsync(SaveSettingRequest request, CancellationToken cancellationToken) =>
        ChangeAsync((services, map) => SettingRefusal(services, map, request) ?? Applied(() => MapChanges.SetSetting(map, request.Project, request.Key.Trim(), MapChanges.SettingValue(request))), cancellationToken);

    public Task<HubResult> DeleteSettingAsync(string project, string key, CancellationToken cancellationToken) =>
        ChangeAsync((_, map) => MapChanges.HasProject(map, project) && MapChanges.RemoveSetting(map, project, key) ? null : HubResult.NotFound($"{project} has no setting {key}."), cancellationToken);

    private async Task<HubResult> ChangeAsync(Func<JsonObject, JsonObject, HubResult?> change, CancellationToken cancellationToken)
    {
        await _gate.WaitAsync(cancellationToken);

        try
        {
            return await ChangeLockedAsync(change, cancellationToken);
        }
        finally
        {
            _gate.Release();
        }
    }

    private async Task<HubResult> ChangeLockedAsync(Func<JsonObject, JsonObject, HubResult?> change, CancellationToken cancellationToken)
    {
        if (!files.HasProject)
        {
            return HubResult.Conflict(options.Value.NoProjectYet);
        }

        if (files.FilesRefusal() is { } filesRefusal)
        {
            return HubResult.Conflict(filesRefusal);
        }

        var manifest = files.ReadManifest();
        var services = DevSecretsFiles.ResourcesOf(manifest);
        var map = files.ReadMap();

        MapChanges.EnsureProjects(map);

        var before = (Manifest: manifest.DeepClone(), Map: map.DeepClone());
        var refusal = change(services, map);

        if (refusal is not null)
            return refusal;

        // A save that changes nothing is not checked and writes nothing.
        if (JsonNode.DeepEquals(before.Manifest, manifest) && JsonNode.DeepEquals(before.Map, map))
        {
            return HubResult.Ok();
        }

        var writeMap = files.HasMapFile || MapChanges.HasContent(map);
        var newErrors = await ScriptErrorsAsync(manifest, map, writeMap, cancellationToken);

        if (newErrors.Count > 0)
            return HubResult.Conflict($"Not saved, the scripts would refuse it: {string.Join(" | ", newErrors)}");

        StoreFileWriter.Write(options.Value.ProjectDir, manifest, map, writeMap);

        return HubResult.Ok();
    }

    // The scripts check the projects of map.json: a store without any has nothing for them (they refuse to run on none).
    private async Task<IReadOnlyList<string>> ScriptErrorsAsync(JsonObject manifest, JsonObject map, bool writeMap, CancellationToken cancellationToken)
    {
        if (MapChanges.Projects(map).Count == 0)
        {
            return [];
        }

        return await NewErrorsAsync(manifest, map, writeMap, cancellationToken);
    }

    private async Task<IReadOnlyList<string>> NewErrorsAsync(JsonObject manifest, JsonObject map, bool writeMap, CancellationToken cancellationToken)
    {
        var folder = Directory.CreateTempSubdirectory("devsecrets-check-").FullName;

        try
        {
            StoreFileWriter.Write(folder, manifest, map, writeMap);

            return await NewErrorsInAsync(folder, cancellationToken);
        }
        finally
        {
            Directory.Delete(folder, recursive: true);
        }
    }

    private async Task<IReadOnlyList<string>> NewErrorsInAsync(string folder, CancellationToken cancellationToken)
    {
        var errors = new List<string>();

        foreach (var valuesFile in files.ValuesFileNames())
            errors.AddRange(await NewErrorsOfAsync(valuesFile, folder, cancellationToken));

        return errors;
    }

    // Errors the files already have don't block a change; the Problems tab lists them.
    private async Task<IEnumerable<string>> NewErrorsOfAsync(string valuesFile, string folder, CancellationToken cancellationToken)
    {
        var before = (await check.ErrorsAsync(valuesFile, null, cancellationToken)).ToHashSet(StringComparer.Ordinal);
        var after = await check.ErrorsAsync(valuesFile, folder, cancellationToken);

        return after.Where(error => !before.Contains(error)).Select(error => $"values.{valuesFile}.json: {error}");
    }

    private static HubResult? Applied(Action change)
    {
        change();

        return null;
    }

    // A project newly added to the app that map.json doesn't have yet gets its (empty) entry there.
    private static void SaveApp(JsonObject services, JsonObject map, string name, JsonObject fields)
    {
        var added = AddedProjects(services, name, fields);

        TrimProjects(fields);
        AppChanges.Apply(services, name, fields);

        foreach (var project in added)
        {
            MapChanges.AddProject(map, project);
        }
    }

    private static void AddProject(JsonObject services, JsonObject map, SaveProjectRequest request)
    {
        MapChanges.AddProject(map, request.Project);
        AppChanges.MoveProject(services, request.Project, request.App);
    }

    private static void RemoveProject(JsonObject services, JsonObject map, string project)
    {
        MapChanges.RemoveProject(map, project);

        foreach (var app in services)
            AppChanges.RemoveProject(app.Value!.AsObject(), project);
    }

    private static HubResult? AppRefusal(JsonObject services, JsonObject map, string name, SaveAppRequest request)
    {
        if (!KebabName().IsMatch(name))
            return HubResult.Invalid("An app name is lower-case letters and digits, joined by single '-' (e.g. shop-web), at most 64 characters.");

        if (request.Fields is not { } fields)
        {
            return HubResult.Invalid("Send the app's fields to save.");
        }

        if (request.IsNew && services.ContainsKey(name))
        {
            return HubResult.Conflict($"There is an app {name} already.");
        }

        var uneditable = AppChanges.UneditableKeys(fields);

        if (uneditable.Length > 0)
        {
            return HubResult.Invalid($"DevHub doesn't save these fields: {string.Join(", ", uneditable)}.");
        }

        var wrongShape = AppChanges.WrongShapeKeys(fields);

        if (wrongShape.Length > 0)
        {
            return HubResult.Invalid($"These fields have the wrong shape: {string.Join(", ", wrongShape)}.");
        }

        return ProjectsRefusal(services, map, name, fields);
    }

    // Only what the save adds is checked: a project the app already lists is not asked again.
    private static HubResult? ProjectsRefusal(JsonObject services, JsonObject map, string name, JsonObject fields)
    {
        var twice = SentProjects(fields).GroupBy(project => project).FirstOrDefault(group => group.Count() > 1)?.Key;

        if (twice is not null)
        {
            return HubResult.Invalid($"{twice} is listed twice.");
        }

        var added = AddedProjects(services, name, fields);
        var owned = added.Select(project => (Project: project, Owner: AppChanges.AppOf(services, project))).FirstOrDefault(entry => entry.Owner is not null);

        if (owned.Owner is not null)
        {
            return HubResult.Conflict($"{owned.Project} is a project of {owned.Owner} already: take it off there first.");
        }

        var invalid = added.Where(project => !MapChanges.HasProject(map, project) && !IsProjectOfARepo(map, project)).ToArray();

        return invalid.Length > 0 ? ProjectPathRefusal(map) : null;
    }

    private static string[] AddedProjects(JsonObject services, string name, JsonObject fields)
    {
        var current = services[name] is JsonObject resource ? ManifestResources.Projects(resource) : [];

        return SentProjects(fields).Except(current).ToArray();
    }

    private static string[] SentProjects(JsonObject fields) =>
        (fields["configProjects"] as JsonArray ?? []).OfType<JsonValue>().Select(project => project.ToString().Trim()).ToArray();

    // The names are stored as checked: without the spaces the request carried.
    private static void TrimProjects(JsonObject fields)
    {
        if (fields["configProjects"] is JsonArray)
        {
            fields["configProjects"] = new JsonArray(SentProjects(fields).Select(project => (JsonNode?)JsonValue.Create(project)).ToArray());
        }
    }

    // Checked on the changed copy: what the app starts, depends on and runs as hooks must exist.
    private static HubResult? SavedAppRefusal(JsonObject services, string name)
    {
        var resource = services[name]!.AsObject();

        return RunRefusal(resource) ?? DependencyRefusal(services, name, resource) ?? HookRefusal(services, resource);
    }

    // The started project must be one of the app's: only those get their settings.
    private static HubResult? RunRefusal(JsonObject resource)
    {
        var project = ManifestResources.RunProject(resource);

        if (project is null || ManifestResources.Projects(resource).Contains(project))
        {
            return null;
        }

        return HubResult.Invalid($"The app starts {project}, which is not one of its projects.");
    }

    private static HubResult? DependencyRefusal(JsonObject services, string name, JsonObject resource)
    {
        var unknown = (resource["dependsOn"] as JsonArray ?? []).Select(app => app?.ToString() ?? "").Where(app => app == name || !services.ContainsKey(app)).ToArray();

        return unknown.Length > 0 ? HubResult.Invalid($"Depends on no other app: {string.Join(", ", unknown)}.") : null;
    }

    // A hook is named by its manifest key, alone or as { "name": …, "path": … }.
    private static HubResult? HookRefusal(JsonObject services, JsonObject resource)
    {
        var defined = ManifestResources.HookNames(services.Root.AsObject());
        var used = (resource["hooks"] as JsonObject ?? []).SelectMany(phase => phase.Value as JsonArray ?? []);
        var unknown = used.Select(hook => (hook as JsonObject)?["name"]?.ToString() ?? hook?.ToString() ?? "").Where(hook => !defined.Contains(hook)).Distinct().ToArray();

        return unknown.Length > 0 ? HubResult.Invalid($"No hook of the manifest: {string.Join(", ", unknown)}.") : null;
    }

    private static HubResult? DeleteAppRefusal(JsonObject services, JsonObject map, string name)
    {
        if (!services.ContainsKey(name))
            return HubResult.NotFound($"No app {name}.");

        var callers = MapChanges.ReferencesTo(map, name);

        return callers.Length > 0 ? HubResult.Conflict($"{name} is still called by: {string.Join("; ", callers)}. Change those settings first.") : null;
    }

    private static HubResult? ProjectRefusal(JsonObject services, JsonObject map, SaveProjectRequest request)
    {
        if (!IsProjectOfARepo(map, request.Project))
        {
            return ProjectPathRefusal(map);
        }

        return services.ContainsKey(request.App) ? null : HubResult.NotFound($"No app {request.App}.");
    }

    private static bool IsProjectOfARepo(JsonObject map, string project) =>
        ProjectPath().IsMatch(project) && map["repos"]?[project.Split('/', 2)[0]] is not null;

    private static HubResult ProjectPathRefusal(JsonObject map) =>
        HubResult.Invalid($"A project is \"<repo>/<path to .csproj>\" with a repo of map.json ({string.Join(", ", map["repos"]?.AsObject().Select(entry => entry.Key) ?? [])}).");

    private static HubResult? DeleteProjectRefusal(JsonObject services, JsonObject map, string project)
    {
        if (!MapChanges.HasProject(map, project))
            return HubResult.NotFound($"No project {project}.");

        var starter = services.FirstOrDefault(app => ManifestResources.RunProject(app.Value!.AsObject()) == project).Key;

        return starter is null ? null : HubResult.Conflict($"{starter} starts {project}: change what it starts first.");
    }

    private static HubResult? SettingRefusal(JsonObject services, JsonObject map, SaveSettingRequest request)
    {
        if (!MapChanges.HasProject(map, request.Project))
            return HubResult.NotFound($"No project {request.Project}.");

        if (string.IsNullOrWhiteSpace(request.Key) || request.Key.Any(char.IsWhiteSpace))
            return HubResult.Invalid("A setting key is the .NET configuration key, e.g. ConnectionStrings:cache, without spaces.");

        return SourceRefusal(services, request);
    }

    // A setting reads either a named value or another app (whose name, part and remote value must make sense).
    private static HubResult? SourceRefusal(JsonObject services, SaveSettingRequest request)
    {
        var isCall = !string.IsNullOrWhiteSpace(request.Service);

        if (isCall == !string.IsNullOrWhiteSpace(request.ValueName))
            return HubResult.Invalid("Choose a named value or a call to an app, not both.");

        if (!isCall)
            return null;

        if (!services.ContainsKey(request.Service!.Trim()))
            return HubResult.NotFound($"No app {request.Service}.");

        if (request.Instance is < 1)
            return HubResult.Invalid("An instance is 1 (the app's first address) or more.");

        return Parts.Contains(request.Part?.Trim()) ? null : HubResult.Invalid("A call reads the app's url, key, user or connection.");
    }

    [GeneratedRegex("^(?=.{1,64}$)[a-z0-9]+(-[a-z0-9]+)*$")]
    private static partial Regex KebabName();

    [GeneratedRegex(@"^[a-z0-9-]+/[^\s]+\.csproj$")]
    private static partial Regex ProjectPath();
}
