namespace PowerLoom.Api.Tests.Probes;

// The host's clock: the system's, unless a test holds it at a moment.
public sealed class TestClock : TimeProvider
{
    public DateTimeOffset? HeldAt { get; set; }

    public override DateTimeOffset GetUtcNow() => HeldAt ?? base.GetUtcNow();
}
