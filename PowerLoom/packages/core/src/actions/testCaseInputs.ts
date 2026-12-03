import { z } from "zod";
import { oneLineInput } from "./inputs";

// What the test case commands that change a note share, described once so every tool explains it the same way.
export const testCaseRepoInput = z.string().trim().min(1).regex(/^[A-Za-z0-9._ -]+$/, "letters, digits, spaces and . _ - only").describe("The catalogue repo (list_repos): its test cases live under test-cases/<its test-case folder>/");
export const testCaseIdInput = z.string().trim().regex(/^CASE-\d+$/, "a case id such as CASE-014").describe("The case's id, e.g. CASE-014 (ids are per repo)");
export const testCaseFeatureInput = z.string().trim().regex(/^[a-z0-9][a-z0-9-]{0,59}$/, "a feature slug: lowercase letters, digits and -, at most 60").describe("The feature, a slug that names the note (test-cases/<repo>/<feature>.md), e.g. autotest");
export const testCaseFeatureNotesInput = z.array(z.string().trim().min(1).max(300)).max(5).optional().describe("Vault paths of the feature's criteria notes; needed only for a feature that has no note yet, and the notes must exist");
export const testCaseStepsInput = z.array(oneLineInput.max(2000)).min(1).max(30).describe("The steps, in order, one line each (1 to 30)");

export const testCaseTextInputs = {
  title: oneLineInput.max(200).describe("The case's title, one line: what it checks"),
  criterion: oneLineInput.max(2000).describe("The acceptance criterion it proves, one line"),
  source: oneLineInput.max(2000).describe("Where the criterion comes from: a [[note]] § heading, a PBI and its AC"),
  data: z.string().trim().max(2000).refine((value) => !/[\r\n]/.test(value), "one line, no line breaks").describe("The data it needs, one line; leave out for none"),
  expected: oneLineInput.max(2000).describe("The expected result, one line"),
};
