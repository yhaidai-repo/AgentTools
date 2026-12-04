import type { TestCaseFilter } from "@/models/TestCaseFilter";
import { pageUrl } from "./pageUrl";

interface TestCasesView extends Partial<TestCaseFilter> {
  open?: string;
  page?: number;
  size?: number;
}

// The Test cases tab's address: its filters, the case opened and the page. "all" and the first page are left out.
export function testCasesUrl(view: TestCasesView): string {
  return pageUrl("/reviews", {
    tab: "cases",
    repo: view.repo === "all" ? undefined : view.repo,
    feature: view.feature === "all" ? undefined : view.feature,
    result: view.result === "all" ? undefined : view.result,
    q: view.search,
    case: view.open,
    page: view.page && view.page > 1 ? view.page : undefined,
    size: view.size,
  });
}
