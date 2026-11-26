// POST /stack/services/{service}/switch: point one dependency of a service at another target (e.g. local or dev).
export interface DependencySwitch {
  dependency: string;
  target: string;
  owner: string;
}
