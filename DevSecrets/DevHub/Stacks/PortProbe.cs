using System.Net.NetworkInformation;

namespace DevSecrets.DevHub.Stacks;

public sealed class PortProbe : IPortProbe
{
    public bool IsListening(int port) =>
        IPGlobalProperties.GetIPGlobalProperties().GetActiveTcpListeners().Any(listener => listener.Port == port);
}
