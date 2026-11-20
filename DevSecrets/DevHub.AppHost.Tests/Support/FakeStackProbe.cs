using DevSecrets.DevHub.Sources;

namespace DevHub.AppHost.Tests.Support;

internal sealed class FakeStackProbe : IStackProbe
{
    public bool Running { get; set; }

    public Task<bool> IsRunningAsync(CancellationToken cancellationToken) => Task.FromResult(Running);
}
