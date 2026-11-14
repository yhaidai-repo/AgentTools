namespace DevHub.AppHost.Hosting;

internal enum StartStepKind
{
    CheckPaths,
    RequireEnvironment,
    Hook,
    Build,
}
