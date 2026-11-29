namespace PowerLoom.MailIntegration.Settings;

// The Microsoft Entra app this install registered (plan AD, user decision 2026-11-12), with the client id and secret entered in Configuration. The
// secret is stored like the other integration secrets and never shown again. Gmail has no client here: it uses the vault's Google account client
// (user decision 2026-11-29).
public sealed class MailOAuthClients
{
    public string MicrosoftClientId { get; set; } = "";

    public string MicrosoftClientSecret { get; set; } = "";

    // The Entra tenant: an id or domain for a single-tenant app, `common` for accounts of any organisation and personal ones.
    public string MicrosoftTenant { get; set; } = "common";

    public bool HasMicrosoft => MicrosoftClientId.Length > 0 && MicrosoftClientSecret.Length > 0;
}
