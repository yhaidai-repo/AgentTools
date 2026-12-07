import type { DraftOutcome } from "./DraftOutcome";
import type { FactProposalInput } from "./FactProposalInput";
import type { NewWwwRecord } from "./NewWwwRecord";
import type { WwwRecordUpdate } from "./WwwRecordUpdate";
import type { Outcome } from "./Outcome";
import type { ProposedFact } from "./ProposedFact";
import type { RecordClosingInput } from "./RecordClosingInput";
import type { RegisterRecordInput } from "./RegisterRecordInput";
import type { VaultDraftInput } from "./VaultDraftInput";
import type { WorkHours } from "./WorkHours";

// A chat's vault writes without file access (stage 5 of the powerloom-mcp design): PowerLoom writes them at once.
export interface CaptureWorkPort {
  captureDraft(vault: string, draft: VaultDraftInput): Promise<Outcome<DraftOutcome>>;
  // The new record's id (e.g. OQ-007).
  addRegisterRecord(vault: string, record: RegisterRecordInput): Promise<Outcome<string>>;
  closeRegisterRecord(vault: string, closing: RecordClosingInput): Promise<Outcome<{ path: string; id: string; status: string }>>;
  // The vault's default re-check period for facts, saved by PowerLoom (the one writer of that setting).
  saveFactSettings(vault: string, settings: { recheckDays: number }): Promise<Outcome<{ recheckDays: number }>>;
  // The vault's work hours, saved by PowerLoom, which checks the time zone and the order of the day.
  saveWorkHours(vault: string, hours: WorkHours): Promise<Outcome<WorkHours>>;
  // A proposed fact: the user gets a question with Accept and Reject buttons and the fact is written when they accept; nothing is written now.
  proposeFact(vault: string, proposal: FactProposalInput): Promise<Outcome<ProposedFact>>;
  // A What-went-wrong record, stored and appended to the vault's www-log.md; the stored record's id.
  createWwwRecord(record: NewWwwRecord): Promise<Outcome<number>>;
  /** The updated record's WWW-nnn. */
  updateWwwRecord(update: WwwRecordUpdate): Promise<Outcome<string>>;
}
