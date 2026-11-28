using MailKit;

namespace PowerLoom.MailIntegration.Client;

// How far one submission got. MailKit reports progress only while it streams the message, which is after the server accepted DATA.
public sealed class SmtpTransfer : ITransferProgress
{
    private bool _hasStarted;
    private bool _isRefused;

    public bool MayHaveArrived => _hasStarted && !_isRefused;

    public void Refused() => _isRefused = true;

    public void Report(long bytesTransferred, long totalSize) => _hasStarted = true;

    public void Report(long bytesTransferred) => _hasStarted = true;
}
