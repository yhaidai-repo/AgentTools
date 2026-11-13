using PowerLoom.Infrastructure.Backlog;

namespace PowerLoom.Features.Flows.Mail;

// The name of a mail's `.eml` task file: the subject made safe by the backlog tree's own rule, kept short.
public static class MailFileName
{
    private const int SubjectMax = 56;

    public static string Eml(string subject) => $"{BacklogTree.SafeName(subject, SubjectMax)}.eml";
}
