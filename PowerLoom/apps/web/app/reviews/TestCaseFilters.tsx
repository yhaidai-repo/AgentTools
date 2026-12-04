import { LinkPicker } from "@/components/LinkPicker";
import { testCasesUrl } from "@/lib/testCasesUrl";
import type { TestCaseFilter, TestCaseResultFilter } from "@/models/TestCaseFilter";

interface TestCaseFiltersProps {
  filter: TestCaseFilter;
  repos: string[];
  features: string[];
}

const RESULT_LABELS: Record<TestCaseResultFilter, string> = {
  all: "Any result",
  pass: "Passed",
  fail: "Failed",
  blocked: "Blocked",
  not_run: "Not run",
  never: "Never run",
};

// Which repo, which feature, which last result and a text search: pickers are links and the search a GET form, so everything lives in the URL.
export function TestCaseFilters({ filter, repos, features }: TestCaseFiltersProps) {
  const hrefWith = (change: Partial<TestCaseFilter>) => testCasesUrl({ ...filter, ...change });

  return (
    <div className="tab-bar register-bar code-rule-bar">
      <LinkPicker label="Repo" value={filter.repo} choices={["all", ...repos].map((repo) => ({ key: repo, label: repo === "all" ? "All repos" : repo, href: hrefWith({ repo, feature: "all" }) }))} />
      <LinkPicker label="Feature" value={filter.feature} choices={["all", ...features].map((feature) => ({ key: feature, label: feature === "all" ? "All features" : feature, href: hrefWith({ feature }) }))} />
      <LinkPicker label="Last result" value={filter.result} choices={(Object.keys(RESULT_LABELS) as TestCaseResultFilter[]).map((result) => ({ key: result, label: RESULT_LABELS[result], href: hrefWith({ result }) }))} />
      <form method="get" action="/reviews" className="pbi-filter code-rule-search">
        <input type="hidden" name="tab" value="cases" />
        <input type="hidden" name="repo" value={filter.repo === "all" ? "" : filter.repo} />
        <input type="hidden" name="feature" value={filter.feature === "all" ? "" : filter.feature} />
        <input type="hidden" name="result" value={filter.result === "all" ? "" : filter.result} />
        <input name="q" type="search" defaultValue={filter.search} placeholder="Search cases" aria-label="Search test cases" size={24} />
      </form>
    </div>
  );
}
