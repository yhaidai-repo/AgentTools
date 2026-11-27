// The database's aggregate of actual / estimate ratios.
export interface RatioRow {
  count: number;
  p50: number | null;
  p80: number | null;
}
