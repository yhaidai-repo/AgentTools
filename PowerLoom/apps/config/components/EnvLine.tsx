// The foot of every page: what only the .env sets. (Confluence is a per-vault integration now: Integrations page.)
export function EnvLine() {
  return <p className="env-line">From .env, restart to change: backlog vault <code>{process.env.VAULT_PATH ?? "not set"}</code> (a folder per vault)</p>;
}
