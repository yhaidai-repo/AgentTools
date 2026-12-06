import { Panel } from "@/components/Panel";
import { SegLinks } from "@/components/SegLinks";
import { TimeSeries } from "@/components/charts/TimeSeries";
import type { PerformanceHistory } from "@/lib/applicationPerformance";
import { IN_PROGRESS_TITLES, hasRequests, performanceServiceOf, performanceServiceOptions } from "@/lib/performanceServices";
import type { PerformanceChartSpec as ChartSpec, PerformanceField as Field } from "@/models/PerformanceChartSpec";

// `keep`: the dashboard's other parameters, which the service links carry along (the tab, the period of the other tabs).
export function PerformanceCharts({ history, keep }: { history: PerformanceHistory | null; keep: Record<string, string> }) {
  const points = history?.points ?? [];
  const measured = points.some(point => point.observedMinutes > 0);
  const series = (field: Field, divisor: number) => points.map(point => ({ at: point.at, value: point[field] == null ? null : point[field] / divisor, observedMinutes: point.observedMinutes }));
  const number = (value: number) => value.toLocaleString("en-US", { maximumFractionDigits: 1 });
  const charts = history ? chartsOf(history) : [];

  return <>
    <div className="section-label">Application performance</div>
    {history && <ServiceSwitch history={history} keep={keep} />}
    <p className="performance-hint">Last {hoursOf(history)} hours · five-minute intervals. Gaps mean no observations. Memory shows the highest sampled use in each interval; CPU the average share of one core.</p>
    {history === null ? <Panel tone="error"><p className="text-error">Performance history is unavailable.</p></Panel>
      : !measured ? <Panel><p>Collecting performance data. Charts appear after the first minute.</p></Panel>
      : <div className="grid three">
        {charts.map(chart => <TimeSeries key={chart.field} title={chart.title} points={series(chart.field, chart.divisor)} format={value => `${number(value)}${chart.unit}`} color={chart.color} />)}
      </div>}
  </>;
}

function ServiceSwitch({ history, keep }: { history: PerformanceHistory; keep: Record<string, string> }) {
  const service = performanceServiceOf(history.service);
  const options = performanceServiceOptions(history.services, service);

  if (options.length < 2) {
    return null;
  }

  return <SegLinks name="service" value={service} options={options} path="/dashboard" keep={keep} small />;
}

// The charts a service has: requests only where it serves them, CPU where it is measured, "in progress" where it has a title.
function chartsOf(history: PerformanceHistory): ChartSpec[] {
  const service = performanceServiceOf(history.service);
  const inProgressTitle = IN_PROGRESS_TITLES[service];
  const requestCharts: ChartSpec[] = hasRequests(service) ? [
    { title: "Requests per minute", field: "requestsPerMinute", divisor: 1, unit: "/min", color: "var(--series-7)" },
    { title: "Average response time", field: "averageLatencyMs", divisor: 1, unit: " ms", color: "var(--series-6)" },
  ] : [];
  const charts: ChartSpec[] = [
    ...requestCharts,
    { title: "Memory use", field: "workingSetBytes", divisor: 1048576, unit: " MiB", color: "var(--series-3)" },
    { title: "CPU use", field: "cpuPercent", divisor: 1, unit: " %", color: "var(--series-4)" },
    ...(inProgressTitle ? [{ title: inProgressTitle, field: "inProgress" as const, divisor: 1, unit: "", color: "var(--series-1)" }] : []),
  ];

  return charts.filter(chart => chart.field === "requestsPerMinute" || history.points.some(point => point[chart.field] != null));
}

function hoursOf(history: PerformanceHistory | null): number {
  return history ? Math.round((Date.parse(history.to) - Date.parse(history.from)) / 3_600_000) : 24;
}
