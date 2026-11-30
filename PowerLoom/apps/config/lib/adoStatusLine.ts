import type { AdoIntegrationValues } from "@/models/AdoIntegrationValues";

// The Azure DevOps card's connection state, in the card's body like GitHub's: connected means switched on and complete,
// the same test the syncs use.
export function isAdoConnected(values: AdoIntegrationValues): boolean {
  return values.enabled && [values.orgUrl, values.project, values.team, values.user].every(Boolean) && values.hasPat;
}

// `typedEnabled` is the switch as it stands in the form: once it differs from the saved one, the line says what the save will do.
export function adoStatusLine(values: AdoIntegrationValues, typedEnabled: boolean = values.enabled): string {
  if (typedEnabled !== values.enabled) {
    return typedEnabled ? "Fill in the fields and save to connect." : "Save to switch the integration off.";
  }

  if (isAdoConnected(values)) {
    return `Connected to ${values.project}.`;
  }

  if (values.enabled) {
    return "Not connected: fill in every field and save.";
  }

  return "Not connected: switch on, fill in the fields and save.";
}
