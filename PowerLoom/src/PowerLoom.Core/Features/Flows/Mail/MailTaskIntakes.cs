namespace PowerLoom.Features.Flows.Mail;

// The intakes by task kind: a kind without one keeps the generic mail task.
public sealed class MailTaskIntakes(IEnumerable<IMailTaskIntake> intakes)
{
    public IMailTaskIntake? Of(string kind) => intakes.FirstOrDefault(intake => intake.Kind == kind);
}
