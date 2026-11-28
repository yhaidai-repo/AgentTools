namespace PowerLoom.Api.Tests.Mail;

// How the fake SMTP server ends a delivery.
public enum SmtpEnding
{
    // Takes the mail and answers QUIT.
    Quit,

    // Hangs up instead of answering the named step.
    DropAtRecipient,
    DropAtData,
    DropAfterData,
    DropAfterAccept,

    // Reads the whole message, then refuses it.
    RejectAfterData,
}
