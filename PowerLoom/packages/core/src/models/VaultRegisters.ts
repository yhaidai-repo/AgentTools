import type { WwwRecord } from "@powerloom/vault";
import type { ProjectRegisterRecord } from "./ProjectRegisterRecord";

// A vault's maintenance records: its What-went-wrong log and every project's registers (known issues, open questions and facts).
export interface VaultRegisters {
  www: WwwRecord[];
  issues: ProjectRegisterRecord[];
  questions: ProjectRegisterRecord[];
  facts: ProjectRegisterRecord[];
}
