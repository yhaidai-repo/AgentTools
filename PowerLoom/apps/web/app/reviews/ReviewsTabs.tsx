import Link from "next/link";

export const REVIEWS_TABS = [
  { key: "reviews", label: "Reviews" },
  { key: "cases", label: "Test cases" },
] as const;

export type ReviewsTab = (typeof REVIEWS_TABS)[number]["key"];

// Temporary home of the test cases list (user, 2026-12-03). Every link names its tab: a link without parameters would reopen the remembered one.
export function ReviewsTabs({ active }: { active: ReviewsTab }) {
  return (
    <nav className="tabs">
      {REVIEWS_TABS.map((tab) => (
        <Link key={tab.key} href={`/reviews?tab=${tab.key}`} className={tab.key === active ? "active" : undefined}>{tab.label}</Link>
      ))}
    </nav>
  );
}
