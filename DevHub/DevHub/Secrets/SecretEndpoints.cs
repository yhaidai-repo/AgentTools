namespace DevSecrets.DevHub.Secrets;

// PowerLoom's way to the dev secrets (behind DevHub's token): an agent learns names only; PowerLoom's runner takes a
// value to type it into its browser or fill an http_request, and the redaction list so its browser never shows one.
public static class SecretEndpoints
{
    private const string SecretsPath = "/secrets";

    public static WebApplication MapSecretEndpoints(this WebApplication app)
    {
        app.MapGet($"{SecretsPath}/names", (DevSecretValues secrets) => TypedResults.Ok(new { names = secrets.Names() }));
        app.MapGet($"{SecretsPath}/value", ValueOf);
        app.MapGet($"{SecretsPath}/redaction", (DevSecretValues secrets) => TypedResults.Ok(new { values = secrets.RedactionValues() }));

        return app;
    }

    private static IResult ValueOf(string name, DevSecretValues secrets)
    {
        var value = secrets.Resolve(name);

        if (value is null)
            return TypedResults.Problem($"No dev-secrets value {name}.", statusCode: StatusCodes.Status404NotFound);

        return TypedResults.Ok(new { value });
    }
}
