// The New task form's test suite fields as typed: `mode` "" is none (a test of the description or a PBI).
export interface TestSuiteFormValues {
  mode: "" | "build" | "regression";
  repo: string;
  features: string[];
  /** One vault path per line. */
  notes: string;
  build: string;
}
