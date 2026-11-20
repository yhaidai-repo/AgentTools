namespace PowerLoom.Infrastructure.ServiceToken;

public sealed class ServiceTokenOptions
{
    public const string Section = "ServiceToken";

    // The shared secret of PowerLoom's own callers (.env POWERLOOM_SERVICE_TOKEN); never logged.
    public string Value { get; set; } = "";

    // The rollout switch: off lets every write through, so a caller that doesn't send the token yet can be unblocked at deploy.
    public bool Enforce { get; set; } = true;
}
