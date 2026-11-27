using DevSecrets.DevHub.Models;

namespace DevSecrets.DevHub.Sources;

public static class SourceEndpoints
{
    public static WebApplication MapSourceEndpoints(this WebApplication app)
    {
        app.MapPost("/repos/import", ImportAsync).WithMetadata(new Microsoft.AspNetCore.Mvc.RequestSizeLimitAttribute(SourceImporter.MaxBundleBytes));

        return app;
    }

    // The body is the raw bundle (git bundle create <file> <tipRef> ^<base>).
    private static async Task<IResult> ImportAsync(HttpRequest request, string repo, string @base, string sha, SourceImporter importer, CancellationToken cancellationToken, string? project = null)
    {
        var result = await importer.ImportAsync(repo, @base, sha.ToLowerInvariant(), request.Body, cancellationToken, project);

        if (!result.IsSuccess)
            return TypedResults.Problem(result.Error, statusCode: result.StatusCode);

        return TypedResults.Ok(result.Value);
    }
}
