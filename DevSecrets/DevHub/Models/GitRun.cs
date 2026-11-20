namespace DevSecrets.DevHub.Models;

public sealed record GitRun(int ExitCode, string Output)
{
    public bool Succeeded => ExitCode == 0;
}
