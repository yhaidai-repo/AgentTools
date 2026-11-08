// The Configuration app's address for the header's link (CONFIG_URL; 127.0.0.1 so the vault cookie is shared).
// Server-side only: the layout puts the finished URL into what it sends to the browser.
export function configUrl(): string {
  return (process.env.CONFIG_URL ?? "http://127.0.0.1:3130").replace(/\/$/, "");
}
