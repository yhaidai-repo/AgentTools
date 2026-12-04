// What a test task with a regression suite can't be created without: the features to replay.
export function suiteProblem(form: FormData): Record<string, string> {
  const isRegression = String(form.get("type") ?? "") === "test" && String(form.get("suiteMode") ?? "") === "regression";

  return isRegression && form.getAll("suiteFeatures").length === 0 ? { suiteFeatures: "Tick the features to replay." } : {};
}
