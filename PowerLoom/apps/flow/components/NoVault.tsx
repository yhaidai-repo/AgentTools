import { configUrl } from "@/lib/configUrl";

// No vault is configured: the Configuration app adds one (Flow has no vault management of its own).
export function NoVault({ title }: { title: string }) {
  const configHref = `${configUrl()}/settings`;

  return (
    <>
      <h1>{title}</h1>
      <div className="card empty">No vault is configured. Add one in <a href={configHref}>Configuration ↗</a>, then come back.</div>
    </>
  );
}
