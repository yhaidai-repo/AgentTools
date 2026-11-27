namespace DevSecrets.DevHub.Models;

public sealed record CliResult(int ExitCode, string Output, string Errors)
{
    public bool Succeeded => ExitCode == 0;
}
