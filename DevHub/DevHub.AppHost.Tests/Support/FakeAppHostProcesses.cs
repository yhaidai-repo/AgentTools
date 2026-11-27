using DevSecrets.DevHub.AppHosts;
using DevSecrets.DevHub.Models;

namespace DevHub.AppHost.Tests.Support;

// Records the folders swept; answers what the test says runs there.
internal sealed class FakeAppHostProcesses : IAppHostProcesses
{
    public List<string> Swept { get; } = [];

    public ProcessSweep Answer { get; set; } = new(0, 0);

    public ProcessSweep EndUnder(string folder)
    {
        Swept.Add(folder);

        return Answer;
    }
}
