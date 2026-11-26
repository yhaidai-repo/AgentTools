import { POWERLOOM_APPS, type PowerLoomApp } from "../models/PowerLoomApp";

const APP_NAMES: Record<PowerLoomApp, string> = { management: "Management", flow: "Flow", config: "Configuration", mcp: "The MCP server" };

// Where a link into another PowerLoom app goes: that app's page, or, when the app was not chosen at installation (the
// installer sets its address variable empty: scripts/Deployment.Apps.ps1, Set-AppUrls), the current app's page that says
// so and shows how to install it (user decision 2026-11-26: a hint, no install button, PowerLoom gets no control of Docker).
export function appHref(app: PowerLoomApp, appUrl: string, path = ""): string {
  if (appUrl === "") {
    return notInstalledHref(app);
  }

  return `${appUrl}${path}`;
}

export function notInstalledHref(app: PowerLoomApp): string {
  return `/not-installed/${app}`;
}

export function isPowerLoomApp(value: string): value is PowerLoomApp {
  return (POWERLOOM_APPS as readonly string[]).includes(value);
}

export function appName(app: PowerLoomApp): string {
  return APP_NAMES[app];
}
