import { confluenceAccessOf, readConfluenceStatus, readOperationsView, type ConfluenceAccess } from "@powerloom/core";
import { getDb } from "@/lib/db";
import { OperationRowForm } from "./OperationRowForm";
import { OperationsFieldsForm } from "./OperationsFieldsForm";
import { capacityFields, confluenceFields, localSqlMemoryFields, retentionFields } from "./operationFields";

// The global operational settings that used to be env variables only (user decision 2026-11-08), each in the tab of the
// settings it belongs with. They are one value for the whole PowerLoom, and the services read them when they need them.

export async function CapacityCard() {
  return <OperationsFieldsForm title="Capacity" description="How many agent tasks run at once, and how long a chat session may stay idle. For the whole PowerLoom." fields={capacityFields(await readOperationsView(getDb()))} />;
}

export async function RetentionCard() {
  return <OperationsFieldsForm title="Log retention" description="How long the logs of the agents' tool calls are kept, for the whole PowerLoom (the cleanup above is per vault). Runs and costs stay in the database." fields={retentionFields(await readOperationsView(getDb()))} />;
}

export async function ConfluenceCard() {
  const db = getDb();
  const view = await readOperationsView(db);
  const access = confluenceAccessOf(await readConfluenceStatus(db), view.saved);
  const note = access.ready ? <>Pages are fetched as {access.email}.</> : <span className="text-warn">Not ready: {missingText(access)}</span>;

  return <OperationsFieldsForm title="Confluence" description="The pages linked from a PBI are fetched with one Atlassian account, read-only. For the whole PowerLoom; the API token stays in .env (CONFLUENCE_API_TOKEN)." fields={confluenceFields(view)} note={note} />;
}

// A row inside the Local SQL card, not a card of its own: it is the one PowerLoom-wide setting of the vault's Local SQL.
export async function LocalSqlMemoryRow() {
  const [field] = localSqlMemoryFields(await readOperationsView(getDb()));

  return <OperationRowForm field={field} tag="all vaults" />;
}

function missingText(access: ConfluenceAccess): string {
  const missing = [access.tokenSet ? null : "the API token (CONFLUENCE_API_TOKEN in .env, then restart)", access.email ? null : "the account email", access.site ? null : "the site (an https address)"].filter(Boolean);

  return `${missing.join(", ")} ${missing.length === 1 ? "is" : "are"} missing.`;
}
