// How a run's page says the run ended, beside its trace: a failure in the error tone, a user's stop or a usage limit in none.
export interface RunEndPanel {
  title: "Failure" | "Stopped" | "Usage limit";
  tone: "error" | null;
}
