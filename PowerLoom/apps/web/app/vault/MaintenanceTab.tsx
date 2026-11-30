import { listVaultTaskSchedules, readFactFindings, readScheduleZone } from "@powerloom/core";
import { listTrash } from "@powerloom/vault";
import type { ReactNode } from "react";
import { Pager } from "@/components/Pager";
import { getDb } from "@/lib/db";
import { REGISTERS, factRows, registerRows, wwwRows, type RegisterKey } from "@/lib/registerRows";
import { projectFolders, readVaultRegisters } from "@/lib/vaultRegisters";
import { vaultUrl } from "@/lib/vaultUrl";
import type { RegisterRow } from "@/models/RegisterRow";
import { ScheduleTable } from "../tasks/ScheduleTable";
import { VaultReviewRuns } from "./VaultReviewRuns";
import { RegisterFilters } from "./RegisterFilters";
import { RegisterTable } from "./RegisterTable";
import { TrashTable } from "./TrashTable";

const PAGE_SIZES = [25, 50, 100];

type MaintenanceParams = { register?: string; show?: string; page?: string; size?: string };

// The vault's maintenance (user decision 2026-10-05): the jobs that keep it current, importing a folder of the PC, then
// one register at a time (user decision 2026-10-18: a switch instead of three long tables; facts are the fourth, 2026-11-14),
// open records first, and the trash.
export async function MaintenanceTab({ root, vault, params, tabs }: { root: string; vault: string; params: MaintenanceParams; tabs: ReactNode }) {
  const registers = await readVaultRegisters(root);
  const projects = await projectFolders(root);
  const trash = await listTrash(root);
  const schedules = await listVaultTaskSchedules(getDb(), vault);
  const register = REGISTERS.find((choice) => choice.key === params.register)?.key ?? "www";
  const factFindings = register === "facts" ? await readFactFindings(getDb(), vault) : undefined;
  const rowsByRegister: Record<RegisterKey, RegisterRow[]> = { www: wwwRows(registers.www), issues: registerRows(registers.issues), questions: registerRows(registers.questions), facts: factRows(registers.facts, factFindings) };
  const onlyOpen = params.show !== "all";
  const rows = rowsByRegister[register].filter((row) => !onlyOpen || row.isOpen);
  const size = PAGE_SIZES.includes(Number(params.size)) ? Number(params.size) : PAGE_SIZES[0];
  const pages = Math.max(Math.ceil(rows.length / size), 1);
  const page = Math.min(Math.max(Number(params.page) || 1, 1), pages);

  return (
    <>
      <div className="tab-bar">{tabs}</div>
      <div className="section-label">Maintenance jobs</div>
      <ScheduleTable schedules={schedules} zone={await readScheduleZone(getDb(), vault)} />
      <VaultReviewRuns vault={vault} />
      <p className="hint">PowerLoom schedules the vault review when the vault is added; its cron is edited on the Tasks page. The drafts job (every 10 min) lists the vault's drafts and ends the merge tasks whose draft is gone; it makes no task.</p>
      <RegisterFilters register={register} onlyOpen={onlyOpen} rowsByRegister={rowsByRegister} />
      <RegisterTable vault={vault} rows={rows.slice((page - 1) * size, page * size)} onlyOpen={onlyOpen} projects={projects} />
      {rows.length > size && <Pager page={page} size={size} sizes={PAGE_SIZES} pages={pages} total={rows.length} noun="records" hrefOf={(change) => vaultUrl({ tab: "maintenance", register, show: onlyOpen ? "open" : "all", page: change.page, size: change.size ?? size })} />}
      <Trash entries={trash} />
    </>
  );
}

// Notes the vault review removed (.trash/): a quiet line while it's empty.
function Trash({ entries }: { entries: Awaited<ReturnType<typeof listTrash>> }) {
  if (entries.length === 0) {
    return <p className="quiet-line">The trash is empty: notes the vault review removes land here, to restore or delete for good.</p>;
  }

  return (
    <>
      <div className="section-label">Trash</div>
      <TrashTable rows={entries.map((entry) => ({ path: entry.path, sizeBytes: entry.sizeBytes, modifiedAt: entry.modifiedAt.toISOString() }))} />
    </>
  );
}
