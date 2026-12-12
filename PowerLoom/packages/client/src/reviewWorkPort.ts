import type { Outcome, QueuedReview, ReviewWorkPort } from "@powerloom/core";
import { accepted } from "./accepted";
import type { PowerLoomClient } from "./createPowerLoomClient";
import { powerloomFailure } from "./powerloomFailure";
import { LONG_REQUEST_TIMEOUT_MS } from "./serviceToken";
import type { components } from "./schema";

export function reviewWorkPort(powerloom: PowerLoomClient): ReviewWorkPort {
  return {
    async addReview(review) {
      const { data, error, response } = await powerloom.POST("/api/reviews", { body: review, signal: AbortSignal.timeout(LONG_REQUEST_TIMEOUT_MS) });

      return data ? { ok: true, value: data } : powerloomFailure(error, response);
    },
    async addLocalReview(review) {
      const { data, error, response } = await powerloom.POST("/api/reviews/local", { body: review, signal: AbortSignal.timeout(LONG_REQUEST_TIMEOUT_MS) });

      return data ? { ok: true, value: data } : powerloomFailure(error, response);
    },
    async queueReview(prId) {
      const { data, error, response } = await powerloom.POST("/api/reviews/queue", { body: { prIds: [prId] }, signal: AbortSignal.timeout(LONG_REQUEST_TIMEOUT_MS) });

      return data ? queuedReview(data) : powerloomFailure(error, response);
    },
    async closeReview(prId, reason) {
      const { data, error, response } = await powerloom.POST("/api/reviews/close", { body: { prIds: [prId], reason } });

      return data ? oneReview(data) : powerloomFailure(error, response);
    },
    async syncPullRequests(vault) {
      return accepted(await powerloom.POST("/api/ado/pull-requests/sync", { body: { vault } }));
    },
    async createReviewFixTask(vault, prId, runId) {
      const { data, error, response } = await powerloom.POST("/api/reviews/{prId}/fix-task", { params: { path: { prId } }, body: { vault, ...(runId === undefined ? {} : { runId }) } });

      return data ? { ok: true, value: { taskId: data.taskId, pbiId: data.pbiId, branch: data.branch, comments: data.comments, workItems: data.workItems.map(Number), skipped: data.skipped.map((entry) => ({ id: entry.id, taskId: entry.taskId })), leftOut: data.leftOut, message: fixTaskMessage(data) } } : powerloomFailure(error, response);
    },
    async syncGitHubPullRequests(vault) {
      return accepted(await powerloom.POST("/api/vaults/{vault}/github/pull-requests/sync", { params: { path: { vault } } }));
    },
  };
}

function fixTaskMessage(task: components["schemas"]["ReviewFixResult"]): string {
  const skipped = task.skipped.length > 0 ? `; ${task.skipped.length} left out (already in an open fix task)` : "";
  const full = task.leftOut.length > 0 ? `; ${task.leftOut.length} more didn't fit the task's size, so they stay open and the next fix task takes them` : "";

  const workItems = task.workItems.length > 0 ? ` and ${task.workItems.length} linked work item(s)` : "";

  return `${task.taskId} created on PBI-${task.pbiId} with ${task.comments.length} comment(s)${workItems}, branch ${task.branch}${skipped}${full}.`;
}

function queuedReview(data: components["schemas"]["ReviewsResult"]): Outcome<QueuedReview> {
  const queued = oneReview(data);

  return queued.ok ? { ok: true, value: { taskId: queued.value, note: data.done[0]?.note ?? null } } : queued;
}

// The review endpoints answer per PR; for one PR, its line is the outcome.
function oneReview(data: components["schemas"]["ReviewsResult"]): Outcome<string> {
  return data.refused.length === 0 ? { ok: true, value: data.done[0]?.value ?? "" } : { ok: false, error: data.refused[0] };
}
