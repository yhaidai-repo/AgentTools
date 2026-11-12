namespace PowerLoom.Contracts;

// The link job of the mail sync (plan AD): the ADO work item links in a mail sync those PBIs, and each new one is raised as New PBI.
// The mail sync hands every mail that links a work item over through this; the ADO integration does the work.
public interface IMailLinkJob
{
    // The mail as an import request (`Source` "mail", `SourceRef` mailbox id and message id). A short summary of what was done;
    // an expected failure (ADO not configured for the vault) is a problem. A mail handed over before without failures does nothing.
    Task<Outcome<string>> ImportAsync(string vault, Imports.PbiImportRequest request, CancellationToken cancellation);

    // The vault-wide steps that follow imports (the discussions of the synced PBIs, the bug batches, New PBI for the new ones): once per
    // mail sync run that ran the link job, not once per mail.
    Task HandOutAsync(string vault, CancellationToken cancellation);
}
