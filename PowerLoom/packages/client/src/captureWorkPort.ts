import type { CaptureWorkPort, WorkHours } from "@powerloom/core";
import type { PowerLoomClient } from "./createPowerLoomClient";
import { powerloomFailure } from "./powerloomFailure";
import type { components } from "./schema";

export function captureWorkPort(powerloom: PowerLoomClient): CaptureWorkPort {
  return {
    async captureDraft(vault, draft) {
      const { data, error, response } = await powerloom.POST("/api/vaults/{vault}/drafts", { params: { path: { vault } }, body: draft });

      return data ? { ok: true, value: { ok: data.ok, mode: data.mode, path: data.path ?? null, errors: data.errors } } : powerloomFailure(error, response);
    },
    async addRegisterRecord(vault, record) {
      const { data, error, response } = await powerloom.POST("/api/vaults/{vault}/register-records", { params: { path: { vault } }, body: record });

      return data ? { ok: true, value: data.id } : powerloomFailure(error, response);
    },
    async createWwwRecord({ vault, ...record }) {
      const { data, error, response } = await powerloom.POST("/api/vaults/{vault}/www-records", { params: { path: { vault } }, body: record });

      return data ? { ok: true, value: data.id } : powerloomFailure(error, response);
    },
    async updateWwwRecord({ vault, ...update }) {
      const { data, error, response } = await powerloom.POST("/api/vaults/{vault}/www-records/update", { params: { path: { vault } }, body: update });

      return data ? { ok: true, value: data.id ?? update.id } : powerloomFailure(error, response);
    },
    async saveFactSettings(vault, settings) {
      const { data, error, response } = await powerloom.PUT("/api/vaults/{vault}/fact-settings", { params: { path: { vault } }, body: settings });

      return data ? { ok: true, value: { recheckDays: data.recheckDays ?? settings.recheckDays } } : powerloomFailure(error, response);
    },
    async saveWorkHours(vault, hours) {
      const { data, error, response } = await powerloom.PUT("/api/vaults/{vault}/work-hours", { params: { path: { vault } }, body: hours });

      return data ? { ok: true, value: workHoursOf(data, hours) } : powerloomFailure(error, response);
    },
    async proposeFact(vault, proposal) {
      const { data, error, response } = await powerloom.POST("/api/vaults/{vault}/fact-proposals", { params: { path: { vault } }, body: proposal });

      return data ? { ok: true, value: data } : powerloomFailure(error, response);
    },
    async closeRegisterRecord(vault, closing) {
      const { data, error, response } = await powerloom.POST("/api/vaults/{vault}/register-records/close", { params: { path: { vault } }, body: closing });

      return data ? { ok: true, value: data } : powerloomFailure(error, response);
    },
  };
}

// The OpenAPI document marks every property optional; PowerLoom answers all of them.
function workHoursOf(saved: components["schemas"]["WorkHoursSettings"], sent: WorkHours): WorkHours {
  return { timeZone: saved.timeZone ?? sent.timeZone, days: saved.days ?? sent.days, start: saved.start ?? sent.start, end: saved.end ?? sent.end };
}
