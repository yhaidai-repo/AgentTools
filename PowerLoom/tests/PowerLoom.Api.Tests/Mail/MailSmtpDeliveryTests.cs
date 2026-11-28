using PowerLoom.MailIntegration.Client.Models;

namespace PowerLoom.Api.Tests.Mail;

// What a delivery that breaks says about the mail: sent, surely not sent, or possibly sent (it was on its way and no refusal came back).
public sealed class MailSmtpDeliveryTests
{
    [Theory]
    [InlineData(SmtpEnding.Quit, true, false)]
    [InlineData(SmtpEnding.DropAfterAccept, true, false)]
    [InlineData(SmtpEnding.DropAfterData, false, true)]
    [InlineData(SmtpEnding.RejectAfterData, false, false)]
    [InlineData(SmtpEnding.DropAtData, false, false)]
    [InlineData(SmtpEnding.DropAtRecipient, false, false)]
    public async Task A_delivery_says_whether_the_server_may_have_the_mail(SmtpEnding ending, bool isSent, bool mayHaveBeenSent)
    {
        using var server = new FakeSmtpServer(ending);

        var check = await new PlainTextMailSender().SendAsync(server.Mailbox, new OutgoingMail("reporter@sender.example", "Re: Report", "Thanks."), CancellationToken.None);

        Assert.True(isSent == check.Ok, check.Detail);
        Assert.Equal(mayHaveBeenSent, check.MayHaveBeenSent);
        await server.Received.WaitAsync(TimeSpan.FromSeconds(10));
    }
}
