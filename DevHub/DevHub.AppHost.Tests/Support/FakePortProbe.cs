using DevSecrets.DevHub.Stacks;

namespace DevHub.AppHost.Tests.Support;

internal sealed class FakePortProbe : IPortProbe
{
    public HashSet<int> Listening { get; } = [];

    public bool IsListening(int port) => Listening.Contains(port);
}
