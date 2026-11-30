// An app or option the release offers that this install was never asked about (the update popup lists them beside Update): its
// name as install.ps1 knows it, the title shown, and its kind (app, option or host).
export interface InstallChoice {
  name: string;
  title: string;
  kind: string;
}
