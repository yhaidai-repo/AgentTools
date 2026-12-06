using DevSecrets.DevHub.Models;

namespace DevSecrets.DevHub.Config;

// The configuration UI's data and changes: apps, dependencies (projects and their settings), secrets (values only on
// request) and problems. Changes to apps and dependencies are checked by the scripts before they are written.
public static class ConfigEndpoints
{
    private const string ConfigPath = "/config";

    public static WebApplication MapConfigEndpoints(this WebApplication app)
    {
        var config = app.MapGroup(ConfigPath).AddEndpointFilter(RefuseOldLayoutAsync);

        config.MapGet("/apps", (ConfigCatalog catalog) => TypedResults.Ok(catalog.GetApps()));
        config.MapGet("/dependencies", (ConfigCatalog catalog) => TypedResults.Ok(catalog.GetDependencies()));
        config.MapGet("/secrets", (ConfigCatalog catalog) => TypedResults.Ok(catalog.GetSecrets()));
        config.MapGet("/choices", (ConfigCatalog catalog) => TypedResults.Ok(catalog.GetChoices()));
        config.MapGet("/launch-profiles", (string project, LaunchProfiles profiles) => TypedResults.Ok(profiles.Of(project)));
        config.MapGet("/secrets/{file}/{name}", RevealSecret);
        config.MapPut("/secrets/{file}/{name}", (string file, string name, SaveSecretRequest request, SecretEditor editor) => ToHttp(editor.Save(file, name, request.Value)));
        config.MapDelete("/secrets/{file}/{name}", (string file, string name, SecretEditor editor) => ToHttp(editor.Delete(file, name)));
        config.MapGet("/problems", (ConfigProblems problems, CancellationToken cancellationToken) => problems.FindAsync(cancellationToken));
        config.MapPut("/apps/{name}", async (string name, SaveAppRequest request, ConfigEditor editor, CancellationToken cancellationToken) => ToHttp(await editor.SaveAppAsync(name, request, cancellationToken)));
        config.MapDelete("/apps/{name}", async (string name, ConfigEditor editor, CancellationToken cancellationToken) => ToHttp(await editor.DeleteAppAsync(name, cancellationToken)));
        config.MapPut("/projects", async (SaveProjectRequest request, ConfigEditor editor, CancellationToken cancellationToken) => ToHttp(await editor.SaveProjectAsync(request, cancellationToken)));
        config.MapDelete("/projects", async (string project, ConfigEditor editor, CancellationToken cancellationToken) => ToHttp(await editor.DeleteProjectAsync(project, cancellationToken)));
        config.MapPut("/settings", async (SaveSettingRequest request, ConfigEditor editor, CancellationToken cancellationToken) => ToHttp(await editor.SaveSettingAsync(request, cancellationToken)));
        config.MapDelete("/settings", async (string project, string key, ConfigEditor editor, CancellationToken cancellationToken) => ToHttp(await editor.DeleteSettingAsync(project, key, cancellationToken)));

        return app;
    }

    private static async ValueTask<object?> RefuseOldLayoutAsync(EndpointFilterInvocationContext context, EndpointFilterDelegate next)
    {
        var files = context.HttpContext.RequestServices.GetRequiredService<DevSecretsFiles>();
        var refusal = files.UnreadableRefusal() ?? files.LayoutRefusal();

        if (refusal is not null)
            return TypedResults.Problem(refusal, statusCode: StatusCodes.Status409Conflict);

        return await next(context);
    }

    private static IResult ToHttp(HubResult result) =>
        result.IsSuccess ? TypedResults.Ok() : TypedResults.Problem(result.Error, statusCode: result.StatusCode);

    private static IResult RevealSecret(string file, string name, ConfigCatalog catalog)
    {
        var secret = catalog.GetSecret(file, name);

        if (secret is null)
            return TypedResults.Problem($"No value '{name}' in values.{file}.json.", statusCode: StatusCodes.Status404NotFound);

        return TypedResults.Ok(secret);
    }
}
