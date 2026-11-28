namespace PowerLoom.MailIntegration.Settings;

// The vault's link job from the mailboxes' old subject lists: the only mailbox with its list, else the first one in list order whose list
// isn't empty, else off with the default subjects.
public static class LinkJobMigration
{
    public static LinkJob From(PreLinkJobSettings stored)
    {
        var chosen = ChosenFrom(stored.Mailboxes ?? []);

        return chosen is null ? new LinkJob() : new LinkJob { MailboxId = chosen.Id, Subjects = SubjectsOf(chosen) };
    }

    private static PreLinkJobMailbox? ChosenFrom(List<PreLinkJobMailbox> mailboxes)
    {
        return mailboxes.Count == 1 ? mailboxes[0] : mailboxes.FirstOrDefault(mailbox => SubjectsOf(mailbox).Count > 0);
    }

    // A mailbox stored without a list ran on the default subjects.
    private static List<string> SubjectsOf(PreLinkJobMailbox mailbox) => mailbox.LinkJobSubjects ?? [.. LinkJob.DefaultSubjects];
}
