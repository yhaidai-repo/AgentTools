// The apps chosen at installation, by their install.ps1 -Apps names (scripts/Deployment.Apps.ps1, Get-InstallChoices).
export const POWERLOOM_APPS = ["management", "flow", "config", "mcp"] as const;

export type PowerLoomApp = (typeof POWERLOOM_APPS)[number];
