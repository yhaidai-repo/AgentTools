import type { ChatLaunch } from "./ChatLaunch";
import type { ChatDestination } from "./ChatDestination";
import type { CloseItemRequest } from "./CloseItemRequest";
import type { CreatePbiInput } from "./CreatePbiInput";
import type { PbiSkillChoices } from "./PbiSkillChoices";
import type { ItemStatus } from "./ItemStatus";
import type { BugReportOrigin } from "./BugReportOrigin";
import type { ReportBugInput } from "./ReportBugInput";
import type { ReportedBug } from "./ReportedBug";
import type { ChatTarget } from "./ChatTarget";
import type { DeadLetter } from "./DeadLetter";
import type { Outcome } from "./Outcome";
import type { SavedSkill } from "./SavedSkill";
import type { AttachmentFile } from "./AttachmentFile";
import type { RemovedSkill } from "./RemovedSkill";
import type { UploadedSkills } from "./UploadedSkills";
import type { SystemStatus } from "./SystemStatus";
import type { AgentWorkPort } from "./AgentWorkPort";
import type { CaptureWorkPort } from "./CaptureWorkPort";
import type { PbiWorkPort } from "./PbiWorkPort";
import type { ReviewWorkPort } from "./ReviewWorkPort";
import type { TaskWorkPort } from "./TaskWorkPort";
import type { VaultWorkPort } from "./VaultWorkPort";
import type { DiagnosticsPort } from "./DiagnosticsPort";
import type { FlowWorkPort } from "./FlowWorkPort";
import type { CodeRulesWorkPort } from "./CodeRulesWorkPort";
import type { TestSuiteWorkPort } from "./TestSuiteWorkPort";
import type { ProblemReportPort } from "./ProblemReportPort";
import type { MailReplyPort } from "./MailReplyPort";
import type { WorkSchedulePort } from "./WorkSchedulePort";

// PowerLoom, the .NET backend taking over the worker's jobs (the vault's powerloom-backend-delivery note). The caller (the
// web, the MCP server) supplies the client; core stays free of HTTP.
export interface PowerLoomPort extends PbiWorkPort, TaskWorkPort, ReviewWorkPort, VaultWorkPort, CaptureWorkPort, AgentWorkPort, DiagnosticsPort, FlowWorkPort, CodeRulesWorkPort, TestSuiteWorkPort, WorkSchedulePort, ProblemReportPort, MailReplyPort {
  // Queues a stored record for its vault's file: the WWW log, or a finding into a project's register.
  addRecord(kind: "www" | "open-question" | "known-issue", sourceId: string): Promise<void>;
  // "Continue with <agent>": writes the chat note (with the item's hand-off section, when it has one) and returns the
  // link that opens the chat.
  openChat(target: ChatTarget, destination?: ChatDestination, handoff?: string | null): Promise<Outcome<ChatLaunch>>;
  // Deletes the PBI in PowerLoom (data now, its notes right after); refused while an agent runs on it.
  deletePbi(adoId: number): Promise<Outcome<string>>;
  // Closes the PBI in PowerLoom (kept for the agents, open items but findings cancelled, open children closed); what was done.
  closePbi(adoId: number, actor: string): Promise<Outcome<string>>;
  // Reopens a PBI the user closed, as new; what was done.
  reopenPbi(adoId: number, actor: string): Promise<Outcome<string>>;
  // Closes a question, finding or human task with the person's answer; `dryRun` only checks that it can be closed.
  closeItem(request: CloseItemRequest, dryRun?: boolean, actor?: string): Promise<Outcome<{ status: ItemStatus }>>;
  // Opens a finished, cancelled, failed or blocked agent task again (not one that waits for its flow or belongs to a finished execution); `startOver`: its next run neither continues the last run's conversation nor gets its result.
  rerunTask(adoId: number | null, itemId: string, startOver: boolean): Promise<Outcome<string>>;
  // Stops the agent task's run in progress; the run keeps what it has and the task is blocked until it is continued.
  stopTask(itemId: string): Promise<Outcome<string>>;
  // Stops one agent session's worker run; the run that asked keeps going and sees the session stopped.
  stopSessionRun(runId: number): Promise<Outcome<number>>;
  // Soft-deletes a question or task.
  deleteItem(adoId: number | null, itemId: string): Promise<Outcome<string>>;
  // Files a bug under a PBI as a PowerLoom work item of type Bug and publishes the New bug event (no Management task).
  reportBug(input: ReportBugInput, actor: string, origin?: BugReportOrigin): Promise<Outcome<ReportedBug>>;
  // Answers a code-review comment (an empty answer takes it back); the comment's pull request.
  answerReviewComment(commentId: string, answer: string | null): Promise<Outcome<{ prId: number; answered: boolean }>>;
  // Deletes a pull request's review from PowerLoom; the deleted PR's title.
  deleteReview(prId: number): Promise<Outcome<string>>;
  // A PBI created in PowerLoom (a child of parentId goes to the parent's vault).
  createPbi(input: CreatePbiInput, actor: string): Promise<Outcome<{ adoId: number }>>;
  // The user's repo list for a PBI; the number saved.
  savePbiRepos(adoId: number, repos: string[]): Promise<Outcome<number>>;
  // The user's skill list for a PBI; the number saved.
  savePbiSkills(choices: PbiSkillChoices): Promise<Outcome<number>>;

  // A new skill: `<name>/SKILL.md` in PowerLoom's own folder (user decision 2026-10-23), or in the user's upload folder.
  createSkill(name: string, content: string, inUserFolder?: boolean): Promise<Outcome<string>>;
  // Skills from a .zip, a folder or loose files (each file's name is its path in the upload) into the user's upload
  // folder; `replace` overwrites a skill that folder has (its old version goes to the trash).
  uploadSkills(files: AttachmentFile[], replace: boolean): Promise<Outcome<UploadedSkills>>;
  // Moves a skill's folder to its folder's trash; `hash` is the SKILL.md the caller read.
  removeSkill(name: string, hash: string): Promise<Outcome<RemovedSkill>>;
  // Rewrites one of PowerLoom's own skills; `hash` is the content the caller read (a stale one is refused), the
  // replaced text becomes a revision.
  saveSkill(name: string, content: string, hash: string): Promise<Outcome<SavedSkill>>;
  // Puts a revision's text back as the skill (the current text becomes a revision too).
  restoreSkill(name: string, revisionId: number, hash: string): Promise<Outcome<SavedSkill>>;
  // Dispatches the agent now, as its schedule would: its open tasks are validated and the valid ones started. With a task id only
  // that task is checked and started, whatever else the agent has open (a fix task is started this way).
  runAgent(agentId: string, taskId?: string): Promise<Outcome<{ agentId: string; openTasks: number; message: string }>>;

  // PowerLoom's view of the running system (the dashboard's Application tab); a failure when PowerLoom itself doesn't answer.
  status(): Promise<Outcome<SystemStatus>>;
  // Messages PowerLoom gave up on (Wolverine's dead letters) sent since `since`: the errors outside a single run.
  deadLetters(since: Date): Promise<Outcome<DeadLetter[]>>;
}
