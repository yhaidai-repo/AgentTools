import { configUrl } from "@/lib/configUrl";
import { ExternalLink, appHref } from "@powerloom/ui";

// No vault is configured: the Configuration app adds one (Flow has no vault management of its own).
export function NoVault({ title }: { title: string }) {
  const configHref = appHref("config", configUrl(), "/settings");

  return (
    <>
      <h1>{title}</h1>
      <div className="card empty">No vault is configured. Add one in <ExternalLink href={configHref}>Configuration ↗</ExternalLink>, then come back.</div>
    </>
  );
}
