namespace DevSecrets.DevHub.AppHosts;

// The Aspire CLI can't be run or can't be understood. The message carries no dashboard token: callers pass it on.
public sealed class AspireCliException(string message) : InvalidOperationException(message);
