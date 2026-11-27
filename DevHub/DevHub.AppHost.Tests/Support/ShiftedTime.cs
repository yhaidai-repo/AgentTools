namespace DevHub.AppHost.Tests.Support;

// The real clock, moved forward on demand; timers stay real, so bounded waits still end.
internal sealed class ShiftedTime : TimeProvider
{
    private TimeSpan _shift;

    public void Advance(TimeSpan by) => _shift += by;

    public override DateTimeOffset GetUtcNow() => base.GetUtcNow() + _shift;
}
