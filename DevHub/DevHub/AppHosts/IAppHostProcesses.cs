using DevSecrets.DevHub.Models;

namespace DevSecrets.DevHub.AppHosts;

public interface IAppHostProcesses
{
    // Ends every process whose program lies in the folder, with the processes it started.
    ProcessSweep EndUnder(string folder);
}
