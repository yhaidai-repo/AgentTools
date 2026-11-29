import type { TaskWorkPort } from "@powerloom/core";
import { accepted } from "./accepted";
import type { PowerLoomClient } from "./createPowerLoomClient";
import { filesForm } from "./filesForm";
import { powerloomFailure } from "./powerloomFailure";

export function taskWorkPort(powerloom: PowerLoomClient): TaskWorkPort {
  return {
    async createTask(task, actor) {
      const { data, error, response } = await powerloom.POST("/api/tasks", { body: { ...task, actor } });

      return data ? { ok: true, value: { id: data.id, pbiId: data.pbiId ?? null } } : powerloomFailure(error, response);
    },
    async saveSchedule(schedule) {
      const { data, error, response } = await powerloom.PUT("/api/task-schedules", { body: schedule });

      return data ? { ok: true, value: { id: data.id, name: data.name, cron: data.cron, enabled: data.enabled } } : powerloomFailure(error, response);
    },
    async startFindingSubmit(request) {
      const { data, error, response } = await powerloom.POST("/api/runs/{runId}/outputs", { params: { path: { runId: 0 } }, body: { rootRunId: null, stepKey: null, outputs: [{ kind: "finding-submit", payload: request }] } });

      return data ? { ok: true, value: undefined } : powerloomFailure(error, response);
    },
    async deleteSchedule(id) {
      return accepted(await powerloom.DELETE("/api/task-schedules/{id}", { params: { path: { id } } }));
    },
    async tickSchedule(id) {
      const { data, error, response } = await powerloom.POST("/api/task-schedules/{id}/tick", { params: { path: { id } } });

      return data ? { ok: true, value: data.result } : powerloomFailure(error, response);
    },
    async saveTaskNotes(itemId, text, loadedText) {
      const { data, error, response } = await powerloom.PUT("/api/items/{id}/user-notes", { params: { path: { id: itemId } }, body: { text, loadedText } });

      return data ? { ok: true, value: data.text } : powerloomFailure(error, response);
    },
    async editTask({ itemId, ...edit }) {
      const { data, error, response } = await powerloom.PUT("/api/tasks/{id}", { params: { path: { id: itemId } }, body: edit });

      return data ? { ok: true, value: data.id } : powerloomFailure(error, response);
    },
    async setTaskPriority(itemId, priority) {
      const { data, error, response } = await powerloom.PUT("/api/tasks/{id}/priority", { params: { path: { id: itemId } }, body: { priority } });

      return data ? { ok: true, value: data.id } : powerloomFailure(error, response);
    },
    async removeTaskDependency(adoId, itemId, dependencyId) {
      const { data, error, response } = await powerloom.DELETE("/api/tasks/{id}/dependencies/{dependencyId}", { params: { path: { id: itemId, dependencyId } }, body: { adoId } });

      return data ? { ok: true, value: { itemId: data.id, dependsOn: data.dependsOn, status: data.status, heldBy: data.heldBy } } : powerloomFailure(error, response);
    },
    async attachToTask(itemId, files) {
      const { data, error, response } = await powerloom.POST("/api/tasks/{id}/attachments", { params: { path: { id: itemId } }, body: filesForm(files) as never, bodySerializer: (body) => body as unknown as FormData });

      return data ? { ok: true, value: data.refs } : powerloomFailure(error, response);
    },
    async checkAttachments(files) {
      return accepted(await powerloom.POST("/api/attachments/check", { body: filesForm(files) as never, bodySerializer: (body) => body as unknown as FormData }));
    },
  };
}
