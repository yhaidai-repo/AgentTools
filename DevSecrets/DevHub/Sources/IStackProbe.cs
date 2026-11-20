namespace DevSecrets.DevHub.Sources;

// Whether a stack really runs on this PC (what Get-LocalStack.ps1 reports, so it also holds after a DevHub restart).
public interface IStackProbe
{
    Task<bool> IsRunningAsync(CancellationToken cancellationToken);
}
