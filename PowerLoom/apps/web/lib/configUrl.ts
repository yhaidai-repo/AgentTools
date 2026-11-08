// The Configuration app's address as the browser sees it (CONFIG_URL; 127.0.0.1 so the vault cookie is shared): the
// header's link and the old /settings paths, which redirect there.
export function configUrl(): string {
  return (process.env.CONFIG_URL ?? "http://127.0.0.1:3130").replace(/\/$/, "");
}
