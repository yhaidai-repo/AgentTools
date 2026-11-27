namespace PowerLoom.MailIntegration.Settings;

// One vault's mail settings, as MailSettingsStore.OfAllVaultsAsync lists them.
public sealed record VaultMailSettings(string Vault, MailSettings Settings);
