import type { CodeRulesWorkPort } from "@powerloom/core";
import type { PowerLoomClient } from "./createPowerLoomClient";
import { powerloomFailure } from "./powerloomFailure";

// The API's bodies name every field, so what a command leaves out is sent as null.
export function codeRulesWorkPort(powerloom: PowerLoomClient): CodeRulesWorkPort {
  return {
    async addCodeRule(vault, rule) {
      const { data, error, response } = await powerloom.POST("/api/vaults/{vault}/code-rules/add", {
        params: { path: { vault } },
        body: { ...rule, repo: rule.repo ?? null, example: rule.example ?? null },
      });

      return data ? { ok: true, value: data } : powerloomFailure(error, response);
    },
    async updateCodeRule(vault, change) {
      const { data, error, response } = await powerloom.POST("/api/vaults/{vault}/code-rules/update", {
        params: { path: { vault } },
        body: { ...change, repo: change.repo ?? null, rule: change.rule ?? null, appliesTo: change.appliesTo ?? null, why: change.why ?? null, example: change.example ?? null },
      });

      return data ? { ok: true, value: data } : powerloomFailure(error, response);
    },
    async retireCodeRule(vault, retirement) {
      const { data, error, response } = await powerloom.POST("/api/vaults/{vault}/code-rules/retire", {
        params: { path: { vault } },
        body: { ...retirement, repo: retirement.repo ?? null, replacedBy: retirement.replacedBy ?? null },
      });

      return data ? { ok: true, value: data } : powerloomFailure(error, response);
    },
    async promoteCodeRules(vault, promotion) {
      const { data, error, response } = await powerloom.POST("/api/vaults/{vault}/code-rules/promote", {
        params: { path: { vault } },
        body: { ...promotion, source: promotion.source ?? null, example: promotion.example ?? null, rules: promotion.rules.map((rule) => ({ ...rule, repoPart: rule.repoPart ?? null })) },
      });

      return data ? { ok: true, value: data } : powerloomFailure(error, response);
    },
  };
}
