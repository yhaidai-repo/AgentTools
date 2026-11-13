import type { GsdRuntime } from "./models/GsdRuntime";

/** A seed's `.planning/config.json` settings for a runtime, and the keys the other runtime left in the file that must go.
 *  Codex gets no Claude model ids (`model_overrides`): GSD omits the model of a sub-agent and it inherits the run's. */
export function runtimeConfig(seed: Record<string, unknown>, runtime: GsdRuntime): { seed: Record<string, unknown>; removed: string[] } {
  if (runtime === "codex") {
    const { model_overrides: _claudeModels, ...rest } = seed;

    return { seed: { ...rest, runtime: "codex", resolve_model_ids: "omit" }, removed: ["model_overrides"] };
  }

  return { seed, removed: ["runtime", "resolve_model_ids"] };
}

/** The agent runtime of a request's model provider. */
export function gsdRuntimeOf(provider: string): GsdRuntime {
  return provider === "openai-codex" ? "codex" : "claude";
}
