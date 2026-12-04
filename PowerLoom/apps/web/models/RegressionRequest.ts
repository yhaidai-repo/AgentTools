// A regression run asked for on the Test cases tab: the repo's catalogue name and the features whose Active cases are replayed.
export interface RegressionRequest {
  repo: string;
  features: string[];
}
