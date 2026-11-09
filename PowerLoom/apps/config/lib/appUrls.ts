// The other apps' addresses as the browser sees them (127.0.0.1, so the vault cookie is shared): the header's links and
// the links from a settings card to the page it is about.
export function managementUrl(): string {
  return (process.env.WEB_URL ?? "http://127.0.0.1:3100").replace(/\/$/, "");
}

export function flowUrl(): string {
  return (process.env.FLOW_URL ?? "http://127.0.0.1:3120").replace(/\/$/, "");
}

// The installer sets an app's address empty when the app isn't installed (the header link is hidden then).
export function isFlowInstalled(): boolean {
  return flowUrl() !== "";
}
