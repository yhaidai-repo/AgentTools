import { testCase, type PowerLoomDb } from "@powerloom/db";
import { asc, eq } from "drizzle-orm";
import type { AdoTestCase } from "../models/autotest/AdoTestCase";

// The Azure DevOps test cases last read for the PBI (read_test_cases saves them), in id order.
export async function loadSavedTestCases(db: PowerLoomDb, pbiId: number): Promise<AdoTestCase[]> {
  return db.select({ id: testCase.adoId, title: testCase.title }).from(testCase).where(eq(testCase.pbiId, pbiId)).orderBy(asc(testCase.adoId));
}
