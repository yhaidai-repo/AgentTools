import type { BugReportOrigin, ChatTarget, CloseItemRequest, CreatePbiInput, DeadLetter, ItemStatus, Outcome, PbiSkillChoices, PowerLoomPort, ReportBugInput, SystemStatus } from "@powerloom/core";
import type { PowerLoomClient } from "./createPowerLoomClient";
import { LONG_REQUEST_TIMEOUT_MS } from "./serviceToken";
import type { components } from "./schema";
import { agentWorkPort } from "./agentWorkPort";
import { diagnosticsPort } from "./diagnosticsPort";
import { flowWorkPort } from "./flowWorkPort";
import { mailReplyPort } from "./mailReplyPort";
import { filesForm } from "./filesForm";
import { captureWorkPort } from "./captureWorkPort";
import { codeRulesWorkPort } from "./codeRulesWorkPort";
import { pbiWorkPort } from "./pbiWorkPort";
import { powerloomFailure, problemDetail } from "./powerloomFailure";
import { problemReportPort } from "./problemReportPort";
import { reviewWorkPort } from "./reviewWorkPort";
import { taskWorkPort } from "./taskWorkPort";
import { testSuiteWorkPort } from "./testSuiteWorkPort";
import { vaultWorkPort } from "./vaultWorkPort";
import { workSchedulePort } from "./workSchedulePort";

// The commands' way to PowerLoom over its API: one adapter for every caller (the web, the MCP server).
export function createPowerLoomPort(powerloom: PowerLoomClient): PowerLoomPort {
  return {
    ...pbiWorkPort(powerloom),
    ...taskWorkPort(powerloom),
    ...reviewWorkPort(powerloom),
    ...vaultWorkPort(powerloom),
    ...captureWorkPort(powerloom),
    ...codeRulesWorkPort(powerloom),
    ...testSuiteWorkPort(powerloom),
    ...agentWorkPort(powerloom),
    ...diagnosticsPort(powerloom),
    ...flowWorkPort(powerloom),
    ...problemReportPort(powerloom),
    ...mailReplyPort(powerloom),
    ...workSchedulePort(powerloom),
    // PowerLoom answers 202 when the record is queued; anything else is an unexpected failure of the change.
    async addRecord(kind, sourceId) {
      const { response, error } = await powerloom.POST("/api/records", { body: { kind, sourceId } });

      if (!response.ok) {
        throw new Error(`PowerLoom didn't take the ${kind} record ${sourceId}: ${problemDetail(error, response)}`);
      }
    },
    async openChat(target, destination, handoff = null) {
      const { data, error, response } = await powerloom.POST("/api/chats", { body: { ...chatRequest(target), destination, handoff }, signal: AbortSignal.timeout(LONG_REQUEST_TIMEOUT_MS) });

      return data ? { ok: true, value: { url: data.url, clipboardText: data.clipboardText } } : powerloomFailure(error, response);
    },
    async deletePbi(adoId) {
      const { data, error, response } = await powerloom.DELETE("/api/pbis", { body: { adoIds: [adoId] } });

      if (!data) {
        return powerloomFailure(error, response);
      }

      return data.refused.length === 0 ? { ok: true, value: data.deleted[0]?.title ?? "" } : { ok: false, error: data.refused[0] };
    },
    async closePbi(adoId, actor) {
      const { data, error, response } = await powerloom.POST("/api/pbis/close", { body: { adoIds: [adoId], actor } });

      return data ? oneChanged(data) : powerloomFailure(error, response);
    },
    async reopenPbi(adoId, actor) {
      const { data, error, response } = await powerloom.POST("/api/pbis/reopen", { body: { adoIds: [adoId], actor } });

      return data ? oneChanged(data) : powerloomFailure(error, response);
    },
    async closeItem(request: CloseItemRequest, dryRun = false, actor?: string) {
      const { data, error, response } = await powerloom.POST("/api/items/{id}/close", {
        params: { path: { id: request.itemId }, header: { "X-PowerLoom-Actor": actor } },
        body: { adoId: request.adoId, decision: request.decision, resolution: request.resolution, hasAttachment: request.hasAttachment, dryRun, answers: answersOf(request) },
      });

      return data ? { ok: true, value: { status: data.status as ItemStatus } } : powerloomFailure(error, response);
    },
    async rerunTask(adoId, itemId, startOver) {
      const { data, error, response } = await powerloom.POST("/api/tasks/rerun", { body: { tasks: [{ adoId, itemId, startOver }] } });

      if (!data) {
        return powerloomFailure(error, response);
      }

      return data.reopened.length === 1 ? { ok: true, value: data.reopened[0] } : { ok: false, error: data.refused[0] ?? "Not reopened." };
    },
    async stopTask(itemId) {
      const { data, error, response } = await powerloom.POST("/api/tasks/{id}/stop", { params: { path: { id: itemId } } });

      return data ? { ok: true, value: data.taskId } : powerloomFailure(error, response);
    },
    async stopSessionRun(runId) {
      const { data, error, response } = await powerloom.POST("/api/runs/{runId}/stop", { params: { path: { runId } } });

      return data ? { ok: true, value: data.runId } : powerloomFailure(error, response);
    },
    async deleteItem(adoId, itemId) {
      const { data, error, response } = await powerloom.DELETE("/api/items/{id}", { params: { path: { id: itemId } }, body: { adoId } });

      return data ? { ok: true, value: data.itemId } : powerloomFailure(error, response);
    },
    async reportBug(input: ReportBugInput, actor: string, origin?: BugReportOrigin) {
      const { data, error, response } = await powerloom.POST("/api/bugs", { body: { parent: input.parent, title: input.title, descriptionMd: input.descriptionMd, priority: input.priority, actor, reportingTaskId: input.taskId ?? null, ...origin } });

      return data ? { ok: true, value: data } : powerloomFailure(error, response);
    },
    async answerReviewComment(commentId, answer) {
      const { data, error, response } = await powerloom.POST("/api/review-comments/{id}/answer", { params: { path: { id: commentId } }, body: { answer } });

      return data ? { ok: true, value: data } : powerloomFailure(error, response);
    },
    async deleteReview(prId) {
      const { data, error, response } = await powerloom.DELETE("/api/reviews", { body: { prIds: [prId] } });

      if (!data) {
        return powerloomFailure(error, response);
      }

      return data.refused.length === 0 ? { ok: true, value: data.done[0]?.value ?? "" } : { ok: false, error: data.refused[0] };
    },
    async createPbi(input: CreatePbiInput, actor: string) {
      const { data, error, response } = await powerloom.POST("/api/pbis", { body: { vault: input.vault ?? null, title: input.title, type: input.type, priority: input.priority, descriptionMd: input.descriptionMd, acceptanceCriteriaMd: input.acceptanceCriteriaMd, parentId: input.parentId, actor } });

      return data ? { ok: true, value: { adoId: data.adoId } } : powerloomFailure(error, response);
    },
    async savePbiRepos(adoId, repos) {
      const { data, error, response } = await powerloom.PUT("/api/pbis/{adoId}/repos", { params: { path: { adoId } }, body: { repos } });

      return data ? { ok: true, value: data.saved } : powerloomFailure(error, response);
    },
    async savePbiSkills(choices: PbiSkillChoices) {
      const { data, error, response } = await powerloom.PUT("/api/pbis/{adoId}/skills", { params: { path: { adoId: choices.adoId } }, body: { skills: choices.skills } });

      return data ? { ok: true, value: data.saved } : powerloomFailure(error, response);
    },
    async createSkill(name, content, inUserFolder) {
      const { data, error, response } = await powerloom.POST("/api/skills", { body: { name, content, inUserFolder: inUserFolder === true } });

      return data ? { ok: true, value: data.name } : powerloomFailure(error, response);
    },
    async uploadSkills(files, replace) {
      const form = filesForm(files);

      form.append("replace", String(replace));

      const { data, error, response } = await powerloom.POST("/api/skills/upload", { body: form as never, bodySerializer: (body) => body as unknown as FormData, signal: AbortSignal.timeout(LONG_REQUEST_TIMEOUT_MS) });

      return data ? { ok: true, value: data } : powerloomFailure(error, response);
    },
    async removeSkill(name, hash) {
      const { data, error, response } = await powerloom.POST("/api/skills/{name}/remove", { params: { path: { name } }, body: { hash } });

      return data ? { ok: true, value: data } : powerloomFailure(error, response);
    },
    async saveSkill(name, content, hash) {
      const { data, error, response } = await powerloom.PUT("/api/skills/{name}", { params: { path: { name } }, body: { content, hash } });

      return data ? { ok: true, value: data } : powerloomFailure(error, response);
    },
    async restoreSkill(name, revisionId, hash) {
      const { data, error, response } = await powerloom.POST("/api/skills/{name}/revisions/{id}/restore", { params: { path: { name, id: revisionId } }, body: { hash } });

      return data ? { ok: true, value: data } : powerloomFailure(error, response);
    },
    async runAgent(agentId, taskId) {
      const { data, error, response } = await powerloom.POST("/api/agents/{agentId}/run", { params: { path: { agentId }, query: { taskId } } });

      return data ? { ok: true, value: { agentId: data.agentId, openTasks: data.openTasks, message: data.message } } : powerloomFailure(error, response);
    },
    // PowerLoom not answering at all is the status's expected miss (the page shows that), not a crash of the caller.
    async status(): Promise<Outcome<SystemStatus>> {
      try {
        const { data, error, response } = await powerloom.GET("/api/status");

        return data ? { ok: true, value: data } : powerloomFailure(error, response);
      } catch (cause) {
        return { ok: false, error: `PowerLoom doesn't answer: ${cause instanceof Error ? cause.message : String(cause)}` };
      }
    },
    async deadLetters(since) {
      const { data, error, response } = await powerloom.GET("/api/dead-letters", { params: { query: { since: since.toISOString() } } });

      return data ? { ok: true, value: data.map(deadLetterOf) } : powerloomFailure(error, response);
    },
  };
}

function answersOf(request: CloseItemRequest): CloseItemRequest["answers"] {
  return request.answers && Object.keys(request.answers).length > 0 ? request.answers : undefined;
}

function deadLetterOf(letter: components["schemas"]["DeadLetterInfo"]): DeadLetter {
  return { ...letter, exceptionType: letter.exceptionType ?? null, exceptionMessage: letter.exceptionMessage ?? null, source: letter.source ?? null, sentAt: new Date(letter.sentAt) };
}

// Close and reopen answer per PBI; for one PBI, its line is the outcome.
function oneChanged(data: { done: string[]; refused: string[] }): Outcome<string> {
  return data.refused.length === 0 ? { ok: true, value: data.done[0] ?? "" } : { ok: false, error: data.refused[0] };
}

function chatRequest(target: ChatTarget): components["schemas"]["OpenChatRequest"] {
  switch (target.kind) {
    case "pbi":
      return { kind: "pbi", id: String(target.adoId) };
    case "item":
      return { kind: "item", id: target.itemId };
    case "review":
      return { kind: "review", id: String(target.prId) };
    case "vault":
      return { kind: "vault", id: target.vault };
  }
}
