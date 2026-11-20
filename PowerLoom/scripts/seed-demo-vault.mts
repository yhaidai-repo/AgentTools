// Seeds, or resets after renders changed it, the neutral demo vault that demonstrations run against
// (docs/demonstration-rendering.md). Safe to run again: fixed ids, the seeded rows and settings are restored.
//   npx tsx scripts/seed-demo-vault.mts --folder <vaults root>/demo [--powerloom http://127.0.0.1:5180]
// DATABASE_URL points at PowerLoom's database (.env's). The folder becomes a vault through PowerLoom's Add vault, which
// prepares it from the templates; the script then writes the demo rows. Demonstrations select it with the start cookie
// powerloom_vault=<folder name>.
import { createHash } from "node:crypto";
import { mkdir } from "node:fs/promises";
import { basename } from "node:path";
import { and, eq, gte, lt } from "drizzle-orm";
import { withServiceToken } from "../packages/client/src/index.ts";
import { config, createDb, runFailureReport, vault, workItem, type PowerLoomDb } from "../packages/db/src/index.ts";
import { DEMO_AREA, DEMO_ITERATION, DEMO_PBIS, DEMO_PROBLEM_REPORTS, DEMO_SANDBOX, FIRST_DEMO_PBI, pbiDescription } from "./demo-vault/demoData.mts";

const args = process.argv.slice(2);
const arg = (name: string) => (args.includes(name) ? args[args.indexOf(name) + 1] : undefined);
const folder = arg("--folder");
const powerloomUrl = (arg("--powerloom") ?? process.env.POWERLOOM_URL ?? "http://127.0.0.1:5180").replace(/\/+$/, "");

if (!folder) {
  throw new Error("Required: --folder <vaults root>/demo [--powerloom <PowerLoom API URL>]");
}

const name = basename(folder.replace(/[\\/]+$/, ""));

// The seed replaces the vault's problem reports and its demo rows: never point it at a working vault.
if (!/^demo(-[a-z0-9-]+)?$/.test(name)) {
  throw new Error(`The demo vault's folder must be named demo or demo-<suffix>, not ${name}.`);
}

const { db, pool } = createDb();

try {
  await ensureVault(db, folder, name);
  await seedPbis(db, name);
  await seedSandbox(db, name);
  await seedProblemReports(db, name);
  console.log(`Demo vault ${name} is seeded. Start cookie for demonstrations: powerloom_vault=${name}`);
} finally {
  await pool.end();
}

async function ensureVault(db: PowerLoomDb, path: string, vaultName: string): Promise<void> {
  const [existing] = await db.select({ name: vault.name, removedAt: vault.removedAt }).from(vault).where(eq(vault.name, vaultName));

  if (existing && !existing.removedAt) {
    console.log(`Vault ${vaultName} exists; refreshing its demo rows.`);

    return;
  }

  await mkdir(path, { recursive: true });

  const response = await withServiceToken()(`${powerloomUrl}/api/vaults`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ folder: path }) });

  if (!response.ok) {
    throw new Error(`PowerLoom refused Add vault for ${path} (${response.status}): ${await response.text()}`);
  }

  console.log(`Added vault ${vaultName} from ${path}.`);
}

async function seedPbis(db: PowerLoomDb, vaultName: string): Promise<void> {
  const rows = DEMO_PBIS.map((pbi, index) => pbiRow(vaultName, FIRST_DEMO_PBI + index, pbi));

  await db.delete(workItem).where(and(eq(workItem.vault, vaultName), gte(workItem.adoId, FIRST_DEMO_PBI + rows.length), lt(workItem.adoId, FIRST_DEMO_PBI + 1000)));

  for (const row of rows) {
    await db.insert(workItem).values(row).onConflictDoUpdate({ target: workItem.adoId, set: { ...row, syncedAt: new Date() } });
  }
}

function pbiRow(vaultName: string, adoId: number, pbi: (typeof DEMO_PBIS)[number]) {
  const descriptionMd = pbiDescription(pbi.title);

  return {
    adoId, vault: vaultName, source: "local" as const, type: "Product Backlog Item", title: pbi.title, adoState: pbi.state,
    pipelineStatus: pbi.status, iterationPath: DEMO_ITERATION, areaPath: DEMO_AREA, effort: String(pbi.effort), rev: 1,
    contentHash: createHash("sha256").update(pbi.title + descriptionMd).digest("hex"), descriptionMd,
    acceptanceCriteriaMd: "- The change is visible in the demo workspace.", priority: 2, backlogPriority: adoId - FIRST_DEMO_PBI + 1,
  };
}

async function seedSandbox(db: PowerLoomDb, vaultName: string): Promise<void> {
  const key = `vault:${vaultName}:sandbox`;

  await db.insert(config).values({ key, value: DEMO_SANDBOX }).onConflictDoUpdate({ target: config.key, set: { value: DEMO_SANDBOX, updatedAt: new Date() } });
}

// Problem reports have no natural key: the vault's reports are replaced by the two samples.
async function seedProblemReports(db: PowerLoomDb, vaultName: string): Promise<void> {
  await db.delete(runFailureReport).where(eq(runFailureReport.vault, vaultName));
  await db.insert(runFailureReport).values(DEMO_PROBLEM_REPORTS.map((report) => ({ ...report, vault: vaultName, origin: "run" as const })));
}
