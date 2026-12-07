import type { Action } from "../models/Action";
import { answerReviewCommentAction } from "./answerReviewCommentAction";
import { closeItemAction } from "./closeItemAction";
import { closePbiAction } from "./closePbiAction";
import { createAgentAction } from "./createAgentAction";
import { updateAgentAction } from "./updateAgentAction";
import { deleteAgentAction } from "./deleteAgentAction";
import { clearProviderLimitAction } from "./clearProviderLimitAction";
import { pauseAgentsAction } from "./pauseAgentsAction";
import { runAgentAction } from "./runAgentAction";
import { saveAgentsGlobalAction } from "./saveAgentsGlobalAction";
import { saveFrameworkAction } from "./saveFrameworkAction";
import { saveSkillAction } from "./saveSkillAction";
import { restoreSkillAction } from "./restoreSkillAction";
import { removeSkillAction } from "./removeSkillAction";
import { saveSkillFoldersAction } from "./saveSkillFoldersAction";
import { createSkillAction } from "./createSkillAction";
import { createWwwRecordAction } from "./createWwwRecordAction";
import { updateWwwRecordAction } from "./updateWwwRecordAction";
import { createPbiAction } from "./createPbiAction";
import { deletePbiAction } from "./deletePbiAction";
import { deleteReviewAction } from "./deleteReviewAction";
import { getPbiAction } from "./getPbiAction";
import { readPbiAction } from "./readPbiAction";
import { readRefAction } from "./readRefAction";
import { openChatAction } from "./openChatAction";
import { reopenPbiAction } from "./reopenPbiAction";
import { reportBugAction } from "./reportBugAction";
import { rerunTaskAction } from "./rerunTaskAction";
import { stopTaskAction } from "./stopTaskAction";
import { editTaskAction } from "./editTaskAction";
import { setTaskPriorityAction } from "./setTaskPriorityAction";
import { removeTaskDependencyAction } from "./removeTaskDependencyAction";
import { savePbiReposAction } from "./savePbiReposAction";
import { updatePbiAction } from "./updatePbiAction";
import { savePbiBranchAction } from "./savePbiBranchAction";
import { savePbiSkillsAction } from "./savePbiSkillsAction";
import { sqlDatabasesAction } from "./sqlDatabasesAction";
import { sqlDescribeAction } from "./sqlDescribeAction";
import { sqlQueryAction } from "./sqlQueryAction";
import { readAttachmentAction } from "./readAttachmentAction";
import { readTestCasesAction } from "./readTestCasesAction";
import { submitFindingAction } from "./submitFindingAction";
import { listPbisAction } from "./listPbisAction";
import { listTasksAction } from "./listTasksAction";
import { getTaskAction } from "./getTaskAction";
import { listTestCasesAction } from "./listTestCasesAction";
import { listSchedulesAction } from "./listSchedulesAction";
import { getScheduleAction } from "./getScheduleAction";
import { listRunsAction } from "./listRunsAction";
import { listFailureReportsAction } from "./listFailureReportsAction";
import { listToolCallsAction } from "./listToolCallsAction";
import { reportFailureAction } from "./reportFailureAction";
import { reportProblemAction } from "./reportProblemAction";
import { sendProblemReportAction } from "./sendProblemReportAction";
import { replyToMailAction } from "./replyToMailAction";
import { getRunAction } from "./getRunAction";
import { readLogsAction } from "./readLogsAction";
import { getRunEventsAction } from "./getRunEventsAction";
import { listAgentsAction } from "./listAgentsAction";
import { getAgentAction } from "./getAgentAction";
import { getAgentsGlobalAction } from "./getAgentsGlobalAction";
import { getFrameworkAction } from "./getFrameworkAction";
import { getUsageSummaryAction } from "./getUsageSummaryAction";
import { getEstimateCalibrationAction } from "./getEstimateCalibrationAction";
import { listDataAccessAction } from "./listDataAccessAction";
import { listDeadLettersAction } from "./listDeadLettersAction";
import { getStatusAction } from "./getStatusAction";
import { readPerformanceAction, readTelemetryLogsAction, listTelemetryTracesAction, getTelemetryTraceAction } from "./diagnosticsActions";
import { getResultAction } from "./getResultAction";
import { listResultVersionsAction } from "./listResultVersionsAction";
import { listReviewsAction } from "./listReviewsAction";
import { getReviewAction } from "./getReviewAction";
import { listVaultNotesAction } from "./listVaultNotesAction";
import { getVaultUsageAction } from "./getVaultUsageAction";
import { getVaultRegistersAction } from "./getVaultRegistersAction";
import { checkCodeRulesAction } from "./checkCodeRulesAction";
import { readCodeRulesAction } from "./readCodeRulesAction";
import { addCodeRuleAction } from "./addCodeRuleAction";
import { updateCodeRuleAction } from "./updateCodeRuleAction";
import { retireCodeRuleAction } from "./retireCodeRuleAction";
import { promoteCodeRulesAction } from "./promoteCodeRulesAction";
import { readTestSuiteAction } from "./readTestSuiteAction";
import { checkTestSuiteAction } from "./checkTestSuiteAction";
import { addTestCaseAction } from "./addTestCaseAction";
import { updateTestCaseAction } from "./updateTestCaseAction";
import { retireTestCaseAction } from "./retireTestCaseAction";
import { createReviewFixTaskAction } from "./createReviewFixTaskAction";
import { listVaultTrashAction } from "./listVaultTrashAction";
import { listSkillsAction } from "./listSkillsAction";
import { getSkillAction } from "./getSkillAction";
import { planPbisAction } from "./planPbisAction";
import { preparePbisAction } from "./preparePbisAction";
import { syncPbisAction } from "./syncPbisAction";
import { importNowAction } from "./importNowAction";
import { getPbiUserNotesAction } from "./getPbiUserNotesAction";
import { attachToPbiAction } from "./attachToPbiAction";
import { addConfluenceLinkAction } from "./addConfluenceLinkAction";
import { removeConfluenceLinkAction } from "./removeConfluenceLinkAction";
import { loadConfluencePageAction } from "./loadConfluencePageAction";
import { createTaskAction } from "./createTaskAction";
import { saveScheduleAction } from "./saveScheduleAction";
import { deleteScheduleAction } from "./deleteScheduleAction";
import { tickScheduleAction } from "./tickScheduleAction";
import { deleteItemAction } from "./deleteItemAction";
import { addLocalReviewAction } from "./addLocalReviewAction";
import { addReviewAction } from "./addReviewAction";
import { queueReviewAction } from "./queueReviewAction";
import { closeReviewAction } from "./closeReviewAction";
import { syncPullRequestsAction } from "./syncPullRequestsAction";
import { enableRepoAction } from "./enableRepoAction";
import { addLocalRepoAction } from "./addLocalRepoAction";
import { removeRepoAction } from "./removeRepoAction";
import { saveRepoCommandsAction } from "./saveRepoCommandsAction";
import { saveOperationsSettingsAction } from "./saveOperationsSettingsAction";
import { saveSandboxSettingsAction } from "./saveSandboxSettingsAction";
import { saveBrowserSettingsAction } from "./saveBrowserSettingsAction";
import { saveSensitiveSettingsAction } from "./saveSensitiveSettingsAction";
import { savePackageFeedAction } from "./savePackageFeedAction";
import { removePackageFeedAction } from "./removePackageFeedAction";
import { addVaultAction } from "./addVaultAction";
import { removeVaultAction } from "./removeVaultAction";
import { restoreTrashAction } from "./restoreTrashAction";
import { deleteTrashAction } from "./deleteTrashAction";
import { runCleanupAction } from "./runCleanupAction";
import { replayDeadLetterAction } from "./replayDeadLetterAction";
import { discardDeadLetterAction } from "./discardDeadLetterAction";
import { discardAllDeadLettersAction } from "./discardAllDeadLettersAction";
import { getSettingsAction } from "./getSettingsAction";
import { captureDraftAction } from "./captureDraftAction";
import { addRegisterRecordAction } from "./addRegisterRecordAction";
import { closeRegisterRecordAction } from "./closeRegisterRecordAction";
import { proposeFactAction } from "./proposeFactAction";
import { saveFactSettingsAction } from "./saveFactSettingsAction";
import { saveWorkHoursSettingsAction } from "./saveWorkHoursSettingsAction";
import { readWorkScheduleAction } from "./readWorkScheduleAction";
import { forecastWorkScheduleAction } from "./forecastWorkScheduleAction";
import { saveWorkScheduleAction } from "./saveWorkScheduleAction";
import { saveFlowAction } from "./saveFlowAction";
import { deleteFlowAction } from "./deleteFlowAction";
import { moveFlowAction } from "./moveFlowAction";
import { runFlowAction } from "./runFlowAction";
import { cancelFlowExecutionAction } from "./cancelFlowExecutionAction";
import { rerunFlowExecutionAction } from "./rerunFlowExecutionAction";
import { startOverFlowExecutionAction } from "./startOverFlowExecutionAction";
import { listFlowsAction } from "./listFlowsAction";
import { getFlowAction } from "./getFlowAction";
import { listFlowExecutionsAction } from "./listFlowExecutionsAction";
import { getFlowExecutionAction } from "./getFlowExecutionAction";
import { listUserActionsAction } from "./listUserActionsAction";

// Every action with a contract (user decision 2026-10-05): what an MCP server lists as tools. Web actions and later
// callers run them through runAction, so each change happens in one place. The user's own notes on a PBI are the user's area
// (user decision 2026-11-18): agents read them with the PBI's context, and only the PBI page saves them (savePbiUserNotesAction).
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- a list of actions with different input and output types
export const ACTIONS: readonly Action<any, any>[] = [
  deletePbiAction,
  closePbiAction,
  reopenPbiAction,
  createPbiAction,
  getPbiAction,
  readRefAction,
  readPbiAction,
  reportBugAction,
  deleteReviewAction,
  savePbiReposAction,
  updatePbiAction,
  savePbiBranchAction,
  savePbiSkillsAction,
  closeItemAction,
  submitFindingAction,
  rerunTaskAction,
  stopTaskAction,
  editTaskAction,
  setTaskPriorityAction,
  removeTaskDependencyAction,
  answerReviewCommentAction,
  createWwwRecordAction,
  updateWwwRecordAction,
  openChatAction,
  createSkillAction,
  createAgentAction,
  updateAgentAction,
  deleteAgentAction,
  pauseAgentsAction,
  clearProviderLimitAction,
  runAgentAction,
  saveAgentsGlobalAction,
  saveFrameworkAction,
  saveSkillAction,
  restoreSkillAction,
  removeSkillAction,
  saveSkillFoldersAction,
  sqlQueryAction,
  sqlDescribeAction,
  sqlDatabasesAction,
  readAttachmentAction,
  readTestCasesAction,
  preparePbisAction,
  planPbisAction,
  syncPbisAction,
  importNowAction,
  getPbiUserNotesAction,
  attachToPbiAction,
  addConfluenceLinkAction,
  removeConfluenceLinkAction,
  loadConfluencePageAction,
  createTaskAction,
  saveScheduleAction,
  deleteScheduleAction,
  tickScheduleAction,
  deleteItemAction,
  addReviewAction,
  addLocalReviewAction,
  queueReviewAction,
  closeReviewAction,
  syncPullRequestsAction,
  enableRepoAction,
  addLocalRepoAction,
  removeRepoAction,
  saveRepoCommandsAction,
  saveSandboxSettingsAction,
  saveOperationsSettingsAction,
  saveBrowserSettingsAction,
  saveSensitiveSettingsAction,
  savePackageFeedAction,
  removePackageFeedAction,
  addVaultAction,
  removeVaultAction,
  restoreTrashAction,
  deleteTrashAction,
  runCleanupAction,
  replayDeadLetterAction,
  discardDeadLetterAction,
  discardAllDeadLettersAction,
  getSettingsAction,
  captureDraftAction,
  reportFailureAction,
  reportProblemAction,
  sendProblemReportAction,
  replyToMailAction,
  addRegisterRecordAction,
  closeRegisterRecordAction,
  proposeFactAction,
  saveFactSettingsAction,
  saveWorkHoursSettingsAction,
  saveWorkScheduleAction,
  addCodeRuleAction,
  updateCodeRuleAction,
  retireCodeRuleAction,
  promoteCodeRulesAction,
  addTestCaseAction,
  updateTestCaseAction,
  retireTestCaseAction,
  // PowerLoom Flow (phase 1, 2026-11-03): the Flow app's writes.
  saveFlowAction,
  deleteFlowAction,
  moveFlowAction,
  runFlowAction,
  cancelFlowExecutionAction,
  rerunFlowExecutionAction,
  startOverFlowExecutionAction,
  // The read actions (stage 2 of the powerloom-mcp design, 2026-10-23): what the pages show, for the chats.
  listPbisAction,
  listTasksAction,
  getTaskAction,
  listTestCasesAction,
  listSchedulesAction,
  getScheduleAction,
  listFlowsAction,
  getFlowAction,
  listFlowExecutionsAction,
  getFlowExecutionAction,
  listRunsAction,
  getRunAction,
  readLogsAction,
  getRunEventsAction,
  listAgentsAction,
  getAgentAction,
  getAgentsGlobalAction,
  getFrameworkAction,
  getUsageSummaryAction,
  getEstimateCalibrationAction,
  readWorkScheduleAction,
  forecastWorkScheduleAction,
  listDataAccessAction,
  listFailureReportsAction,
  listToolCallsAction,
  listDeadLettersAction,
  getStatusAction,
  readPerformanceAction,
  readTelemetryLogsAction,
  listTelemetryTracesAction,
  getTelemetryTraceAction,
  getResultAction,
  listResultVersionsAction,
  listReviewsAction,
  getReviewAction,
  listVaultNotesAction,
  getVaultUsageAction,
  getVaultRegistersAction,
  checkCodeRulesAction,
  readCodeRulesAction,
  checkTestSuiteAction,
  readTestSuiteAction,
  createReviewFixTaskAction,
  listVaultTrashAction,
  listSkillsAction,
  getSkillAction,
  listUserActionsAction,
];

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- see ACTIONS
export function findAction(name: string): Action<any, any> | null {
  return ACTIONS.find((action) => action.name === name) ?? null;
}
