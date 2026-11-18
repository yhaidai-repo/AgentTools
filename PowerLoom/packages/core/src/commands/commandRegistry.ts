import type { Command } from "../models/Command";
import { answerReviewCommentCommand } from "./answerReviewCommentCommand";
import { closeItemCommand } from "./closeItemCommand";
import { closePbiCommand } from "./closePbiCommand";
import { createAgentCommand } from "./createAgentCommand";
import { updateAgentCommand } from "./updateAgentCommand";
import { deleteAgentCommand } from "./deleteAgentCommand";
import { clearProviderLimitCommand } from "./clearProviderLimitCommand";
import { pauseAgentsCommand } from "./pauseAgentsCommand";
import { runAgentCommand } from "./runAgentCommand";
import { saveAgentsGlobalCommand } from "./saveAgentsGlobalCommand";
import { saveFrameworkCommand } from "./saveFrameworkCommand";
import { saveSkillCommand } from "./saveSkillCommand";
import { restoreSkillCommand } from "./restoreSkillCommand";
import { createSkillCommand } from "./createSkillCommand";
import { createWwwRecordCommand } from "./createWwwRecordCommand";
import { createPbiCommand } from "./createPbiCommand";
import { deletePbiCommand } from "./deletePbiCommand";
import { deleteReviewCommand } from "./deleteReviewCommand";
import { finishPbiCommand } from "./finishPbiCommand";
import { getPbiCommand } from "./getPbiCommand";
import { readPbiCommand } from "./readPbiCommand";
import { readRefCommand } from "./readRefCommand";
import { openChatCommand } from "./openChatCommand";
import { reopenPbiCommand } from "./reopenPbiCommand";
import { reportBugCommand } from "./reportBugCommand";
import { rerunTaskCommand } from "./rerunTaskCommand";
import { stopTaskCommand } from "./stopTaskCommand";
import { editTaskCommand } from "./editTaskCommand";
import { removeTaskDependencyCommand } from "./removeTaskDependencyCommand";
import { savePbiReposCommand } from "./savePbiReposCommand";
import { updatePbiCommand } from "./updatePbiCommand";
import { savePbiBranchCommand } from "./savePbiBranchCommand";
import { savePbiSkillsCommand } from "./savePbiSkillsCommand";
import { sqlDatabasesCommand } from "./sqlDatabasesCommand";
import { sqlDescribeCommand } from "./sqlDescribeCommand";
import { sqlQueryCommand } from "./sqlQueryCommand";
import { submitFindingCommand } from "./submitFindingCommand";
import { listPbisCommand } from "./listPbisCommand";
import { listTasksCommand } from "./listTasksCommand";
import { getTaskCommand } from "./getTaskCommand";
import { listTestCasesCommand } from "./listTestCasesCommand";
import { listSchedulesCommand } from "./listSchedulesCommand";
import { getScheduleCommand } from "./getScheduleCommand";
import { listRunsCommand } from "./listRunsCommand";
import { listFailureReportsCommand } from "./listFailureReportsCommand";
import { listToolCallsCommand } from "./listToolCallsCommand";
import { reportFailureCommand } from "./reportFailureCommand";
import { getRunCommand } from "./getRunCommand";
import { readLogsCommand } from "./readLogsCommand";
import { getRunEventsCommand } from "./getRunEventsCommand";
import { listAgentsCommand } from "./listAgentsCommand";
import { getAgentCommand } from "./getAgentCommand";
import { getAgentsGlobalCommand } from "./getAgentsGlobalCommand";
import { getFrameworkCommand } from "./getFrameworkCommand";
import { getUsageSummaryCommand } from "./getUsageSummaryCommand";
import { listDataAccessCommand } from "./listDataAccessCommand";
import { listDeadLettersCommand } from "./listDeadLettersCommand";
import { getStatusCommand } from "./getStatusCommand";
import { readPerformanceCommand, readTelemetryLogsCommand, listTelemetryTracesCommand, getTelemetryTraceCommand } from "./diagnosticsCommands";
import { getResultCommand } from "./getResultCommand";
import { listResultVersionsCommand } from "./listResultVersionsCommand";
import { listReviewsCommand } from "./listReviewsCommand";
import { getReviewCommand } from "./getReviewCommand";
import { listVaultNotesCommand } from "./listVaultNotesCommand";
import { getVaultUsageCommand } from "./getVaultUsageCommand";
import { getVaultRegistersCommand } from "./getVaultRegistersCommand";
import { checkCodeRulesCommand } from "./checkCodeRulesCommand";
import { readCodeRulesCommand } from "./readCodeRulesCommand";
import { addCodeRuleCommand } from "./addCodeRuleCommand";
import { updateCodeRuleCommand } from "./updateCodeRuleCommand";
import { retireCodeRuleCommand } from "./retireCodeRuleCommand";
import { promoteCodeRulesCommand } from "./promoteCodeRulesCommand";
import { createReviewFixTaskCommand } from "./createReviewFixTaskCommand";
import { listVaultTrashCommand } from "./listVaultTrashCommand";
import { listSkillsCommand } from "./listSkillsCommand";
import { getSkillCommand } from "./getSkillCommand";
import { planPbisCommand } from "./planPbisCommand";
import { preparePbisCommand } from "./preparePbisCommand";
import { syncPbisCommand } from "./syncPbisCommand";
import { importNowCommand } from "./importNowCommand";
import { getPbiUserNotesCommand } from "./getPbiUserNotesCommand";
import { attachToPbiCommand } from "./attachToPbiCommand";
import { addConfluenceLinkCommand } from "./addConfluenceLinkCommand";
import { removeConfluenceLinkCommand } from "./removeConfluenceLinkCommand";
import { loadConfluencePageCommand } from "./loadConfluencePageCommand";
import { createTaskCommand } from "./createTaskCommand";
import { saveScheduleCommand } from "./saveScheduleCommand";
import { deleteScheduleCommand } from "./deleteScheduleCommand";
import { tickScheduleCommand } from "./tickScheduleCommand";
import { deleteItemCommand } from "./deleteItemCommand";
import { saveTaskNotesCommand } from "./saveTaskNotesCommand";
import { addLocalReviewCommand } from "./addLocalReviewCommand";
import { addReviewCommand } from "./addReviewCommand";
import { queueReviewCommand } from "./queueReviewCommand";
import { closeReviewCommand } from "./closeReviewCommand";
import { syncPullRequestsCommand } from "./syncPullRequestsCommand";
import { enableRepoCommand } from "./enableRepoCommand";
import { addLocalRepoCommand } from "./addLocalRepoCommand";
import { removeRepoCommand } from "./removeRepoCommand";
import { saveRepoCommandsCommand } from "./saveRepoCommandsCommand";
import { saveOperationsSettingsCommand } from "./saveOperationsSettingsCommand";
import { saveSandboxSettingsCommand } from "./saveSandboxSettingsCommand";
import { saveBrowserSettingsCommand } from "./saveBrowserSettingsCommand";
import { saveSensitiveSettingsCommand } from "./saveSensitiveSettingsCommand";
import { savePackageFeedCommand } from "./savePackageFeedCommand";
import { removePackageFeedCommand } from "./removePackageFeedCommand";
import { addVaultCommand } from "./addVaultCommand";
import { removeVaultCommand } from "./removeVaultCommand";
import { restoreTrashCommand } from "./restoreTrashCommand";
import { deleteTrashCommand } from "./deleteTrashCommand";
import { runCleanupCommand } from "./runCleanupCommand";
import { replayDeadLetterCommand } from "./replayDeadLetterCommand";
import { discardDeadLetterCommand } from "./discardDeadLetterCommand";
import { getSettingsCommand } from "./getSettingsCommand";
import { captureDraftCommand } from "./captureDraftCommand";
import { addRegisterRecordCommand } from "./addRegisterRecordCommand";
import { closeRegisterRecordCommand } from "./closeRegisterRecordCommand";
import { proposeFactCommand } from "./proposeFactCommand";
import { saveFactSettingsCommand } from "./saveFactSettingsCommand";
import { saveFlowCommand } from "./saveFlowCommand";
import { deleteFlowCommand } from "./deleteFlowCommand";
import { moveFlowCommand } from "./moveFlowCommand";
import { runFlowCommand } from "./runFlowCommand";
import { cancelFlowExecutionCommand } from "./cancelFlowExecutionCommand";
import { rerunFlowExecutionCommand } from "./rerunFlowExecutionCommand";
import { startOverFlowExecutionCommand } from "./startOverFlowExecutionCommand";
import { listFlowsCommand } from "./listFlowsCommand";
import { getFlowCommand } from "./getFlowCommand";
import { listFlowExecutionsCommand } from "./listFlowExecutionsCommand";
import { getFlowExecutionCommand } from "./getFlowExecutionCommand";

// Every command with a contract (user decision 2026-10-05): what an MCP server lists as tools. Web actions and later
// callers run them through runCommand, so each change happens in one place. The user's own notes on a PBI are the user's area
// (user decision 2026-11-18): agents read them with the PBI's context, and only the PBI page saves them (savePbiUserNotesCommand).
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- a list of commands with different input and output types
export const COMMANDS: readonly Command<any, any>[] = [
  finishPbiCommand,
  deletePbiCommand,
  closePbiCommand,
  reopenPbiCommand,
  createPbiCommand,
  getPbiCommand,
  readRefCommand,
  readPbiCommand,
  reportBugCommand,
  deleteReviewCommand,
  savePbiReposCommand,
  updatePbiCommand,
  savePbiBranchCommand,
  savePbiSkillsCommand,
  closeItemCommand,
  submitFindingCommand,
  rerunTaskCommand,
  stopTaskCommand,
  editTaskCommand,
  removeTaskDependencyCommand,
  answerReviewCommentCommand,
  createWwwRecordCommand,
  openChatCommand,
  createSkillCommand,
  createAgentCommand,
  updateAgentCommand,
  deleteAgentCommand,
  pauseAgentsCommand,
  clearProviderLimitCommand,
  runAgentCommand,
  saveAgentsGlobalCommand,
  saveFrameworkCommand,
  saveSkillCommand,
  restoreSkillCommand,
  sqlQueryCommand,
  sqlDescribeCommand,
  sqlDatabasesCommand,
  preparePbisCommand,
  planPbisCommand,
  syncPbisCommand,
  importNowCommand,
  getPbiUserNotesCommand,
  attachToPbiCommand,
  addConfluenceLinkCommand,
  removeConfluenceLinkCommand,
  loadConfluencePageCommand,
  createTaskCommand,
  saveScheduleCommand,
  deleteScheduleCommand,
  tickScheduleCommand,
  deleteItemCommand,
  saveTaskNotesCommand,
  addReviewCommand,
  addLocalReviewCommand,
  queueReviewCommand,
  closeReviewCommand,
  syncPullRequestsCommand,
  enableRepoCommand,
  addLocalRepoCommand,
  removeRepoCommand,
  saveRepoCommandsCommand,
  saveSandboxSettingsCommand,
  saveOperationsSettingsCommand,
  saveBrowserSettingsCommand,
  saveSensitiveSettingsCommand,
  savePackageFeedCommand,
  removePackageFeedCommand,
  addVaultCommand,
  removeVaultCommand,
  restoreTrashCommand,
  deleteTrashCommand,
  runCleanupCommand,
  replayDeadLetterCommand,
  discardDeadLetterCommand,
  getSettingsCommand,
  captureDraftCommand,
  reportFailureCommand,
  addRegisterRecordCommand,
  closeRegisterRecordCommand,
  proposeFactCommand,
  saveFactSettingsCommand,
  addCodeRuleCommand,
  updateCodeRuleCommand,
  retireCodeRuleCommand,
  promoteCodeRulesCommand,
  // PowerLoom Flow (phase 1, 2026-11-03): the Flow app's writes.
  saveFlowCommand,
  deleteFlowCommand,
  moveFlowCommand,
  runFlowCommand,
  cancelFlowExecutionCommand,
  rerunFlowExecutionCommand,
  startOverFlowExecutionCommand,
  // The read commands (stage 2 of the powerloom-mcp design, 2026-10-23): what the pages show, for the chats.
  listPbisCommand,
  listTasksCommand,
  getTaskCommand,
  listTestCasesCommand,
  listSchedulesCommand,
  getScheduleCommand,
  listFlowsCommand,
  getFlowCommand,
  listFlowExecutionsCommand,
  getFlowExecutionCommand,
  listRunsCommand,
  getRunCommand,
  readLogsCommand,
  getRunEventsCommand,
  listAgentsCommand,
  getAgentCommand,
  getAgentsGlobalCommand,
  getFrameworkCommand,
  getUsageSummaryCommand,
  listDataAccessCommand,
  listFailureReportsCommand,
  listToolCallsCommand,
  listDeadLettersCommand,
  getStatusCommand,
  readPerformanceCommand,
  readTelemetryLogsCommand,
  listTelemetryTracesCommand,
  getTelemetryTraceCommand,
  getResultCommand,
  listResultVersionsCommand,
  listReviewsCommand,
  getReviewCommand,
  listVaultNotesCommand,
  getVaultUsageCommand,
  getVaultRegistersCommand,
  checkCodeRulesCommand,
  readCodeRulesCommand,
  createReviewFixTaskCommand,
  listVaultTrashCommand,
  listSkillsCommand,
  getSkillCommand,
];

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- see COMMANDS
export function findCommand(name: string): Command<any, any> | null {
  return COMMANDS.find((command) => command.name === name) ?? null;
}
