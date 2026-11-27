import type { WorkSchedulePort } from "@powerloom/core";
import type { PowerLoomClient } from "./createPowerLoomClient";
import { powerloomFailure } from "./powerloomFailure";

export function workSchedulePort(powerloom: PowerLoomClient): WorkSchedulePort {
  return {
    async readWorkSchedule(vault) {
      const { data, error, response } = await powerloom.GET("/api/vaults/{vault}/schedule", { params: { path: { vault } }, cache: "no-store" });

      return data ? { ok: true, value: data } : powerloomFailure(error, response);
    },
    async forecastWorkSchedule(vault, request) {
      const { data, error, response } = await powerloom.POST("/api/vaults/{vault}/schedule/forecast", { params: { path: { vault } }, body: request });

      return data ? { ok: true, value: data } : powerloomFailure(error, response);
    },
    async saveWorkSchedule(vault, request) {
      const { data, error, response } = await powerloom.PUT("/api/vaults/{vault}/schedule", { params: { path: { vault } }, body: request });

      return data ? { ok: true, value: data } : powerloomFailure(error, response);
    },
    async proposeWorkSchedule(vault, request) {
      const { data, error, response } = await powerloom.POST("/api/vaults/{vault}/schedule/proposals", { params: { path: { vault } }, body: request });

      return data ? { ok: true, value: data } : powerloomFailure(error, response);
    },
  };
}
