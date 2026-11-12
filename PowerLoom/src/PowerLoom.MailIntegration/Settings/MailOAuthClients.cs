namespace PowerLoom.MailIntegration.Settings;

// The OAuth apps this install registered (plan AD, user decision 2026-11-12): a Google Cloud OAuth client and a Microsoft Entra app, with
// the client id and secret entered in Configuration. Secrets are stored like the other integration secrets and never shown again.
public sealed class MailOAuthClients
{
    public string GoogleClientId { get; set; } = "";

    public string GoogleClientSecret { get; set; } = "";

    public string MicrosoftClientId { get; set; } = "";

    public string MicrosoftClientSecret { get; set; } = "";

    // The Entra tenant: an id or domain for a single-tenant app, `common` for accounts of any organisation and personal ones.
    public string MicrosoftTenant { get; set; } = "common";

    public bool HasGoogle => GoogleClientId.Length > 0 && GoogleClientSecret.Length > 0;

    public bool HasMicrosoft => MicrosoftClientId.Length > 0 && MicrosoftClientSecret.Length > 0;
}
