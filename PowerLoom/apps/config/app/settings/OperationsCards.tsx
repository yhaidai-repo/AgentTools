import { readOperationsView } from "@powerloom/core";
import { getDb } from "@/lib/db";
import { OperationRowForm } from "./OperationRowForm";
import { OperationsFieldsForm } from "./OperationsFieldsForm";
import { capacityFields, localSqlMemoryFields, retentionFields } from "./operationFields";

// The global operational settings that used to be env variables only (user decision 2026-11-08), each in the tab of the
// settings it belongs with. They are one value for the whole PowerLoom, and the services read them when they need them.

export async function CapacityCard() {
  return <OperationsFieldsForm title="Capacity" description="How many agent tasks run at once, how long a chat session may stay idle, and how long a provider's agents wait after a usage limit with no reset time. For the whole PowerLoom." fields={capacityFields(await readOperationsView(getDb()))} />;
}

export async function RetentionCard() {
  return <OperationsFieldsForm title="Log retention" description="How long the logs of the agents' tool calls are kept, for the whole PowerLoom (the cleanup above is per vault). Runs and costs stay in the database." fields={retentionFields(await readOperationsView(getDb()))} />;
}

// A row inside the Local SQL card, not a card of its own: it is the one PowerLoom-wide setting of the vault's Local SQL.
export async function LocalSqlMemoryRow() {
  const [field] = localSqlMemoryFields(await readOperationsView(getDb()));

  return <OperationRowForm field={field} tag="all vaults" />;
}
