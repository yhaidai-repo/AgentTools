using System.Net;
using System.Net.Sockets;
using System.Text;
using PowerLoom.MailIntegration.Settings;

namespace PowerLoom.Api.Tests.Mail;

// Just enough SMTP for one signed-in delivery on this machine, without TLS, ending the way a test asks. No network, no account.
internal sealed class FakeSmtpServer : IDisposable
{
    private readonly TcpListener _listener = new(IPAddress.Loopback, 0);
    private readonly SmtpEnding _ending;

    public FakeSmtpServer(SmtpEnding ending = SmtpEnding.Quit)
    {
        _ending = ending;
        _listener.Start();
        Received = ServeAsync();
    }

    // The mail as it came over the wire; empty when the server hung up before it.
    public Task<string> Received { get; }

    public MailboxConnection Mailbox => new() { Name = "Test", Kind = MailboxKinds.Imap, Account = "me@example.com", ImapUser = "me@example.com", ImapPassword = "secret", SmtpHost = "127.0.0.1", SmtpPort = ((IPEndPoint)_listener.LocalEndpoint).Port };

    public void Dispose() => _listener.Dispose();

    private async Task<string> ServeAsync()
    {
        using var client = await _listener.AcceptTcpClientAsync();
        var stream = client.GetStream();
        var reader = new StreamReader(stream, Encoding.Latin1);

        await ReplyAsync(stream, "220 test ESMTP ready");

        return await ReachDataAsync(stream, reader) ? await TakeMailAsync(stream, reader) : "";
    }

    // Answers up to DATA; false when the server hangs up on the way there.
    private async Task<bool> ReachDataAsync(Stream stream, StreamReader reader)
    {
        var command = await ReadCommandAsync(reader);

        while (!Starts(command, "DATA"))
        {
            if (_ending == SmtpEnding.DropAtRecipient && Starts(command, "RCPT"))
                return false;

            await ReplyAsync(stream, AnswerTo(command));
            command = await ReadCommandAsync(reader);
        }

        if (_ending == SmtpEnding.DropAtData)
            return false;

        await ReplyAsync(stream, "354 go ahead");

        return true;
    }

    private async Task<string> TakeMailAsync(Stream stream, StreamReader reader)
    {
        var mail = await ReadDataAsync(reader);

        if (_ending == SmtpEnding.DropAfterData)
            return mail;

        await ReplyAsync(stream, _ending == SmtpEnding.RejectAfterData ? "554 message refused" : "250 accepted");

        if (_ending != SmtpEnding.DropAfterAccept)
            await SayGoodbyeAsync(stream, reader);

        return mail;
    }

    private static async Task SayGoodbyeAsync(Stream stream, StreamReader reader)
    {
        var command = await reader.ReadLineAsync();

        while (command is not null && !Starts(command, "QUIT"))
        {
            await ReplyAsync(stream, "250 ok");
            command = await reader.ReadLineAsync();
        }

        if (command is not null)
            await ReplyAsync(stream, "221 bye");
    }

    private static async Task<string> ReadCommandAsync(StreamReader reader)
    {
        return await reader.ReadLineAsync() ?? throw new IOException("The client hung up before DATA.");
    }

    // The mail ends at a line holding one dot; a line starting with a dot travels with one more.
    private static async Task<string> ReadDataAsync(StreamReader reader)
    {
        var data = new StringBuilder();
        var line = await reader.ReadLineAsync();

        while (line is not null && line != ".")
        {
            data.Append(line.StartsWith('.') ? line[1..] : line).Append("\r\n");
            line = await reader.ReadLineAsync();
        }

        return data.ToString();
    }

    private static string AnswerTo(string command)
    {
        if (Starts(command, "EHLO"))
            return "250-test\r\n250 AUTH PLAIN";

        return Starts(command, "AUTH") ? "235 signed in" : "250 ok";
    }

    private static bool Starts(string command, string verb) => command.StartsWith(verb, StringComparison.OrdinalIgnoreCase);

    private static Task ReplyAsync(Stream stream, string reply) => stream.WriteAsync(Encoding.ASCII.GetBytes(reply + "\r\n")).AsTask();
}
